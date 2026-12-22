import "server-only";
/**
 * JSON API for the Speed Mobiles staff app (Expo, Android + iOS).
 *   Auth:   POST /api/m/session {email,password} -> { token, me }   then  Authorization: Bearer <token>
 *   Every handler resolves the actor from the session, enforces the role and branch scope, and reuses
 *   the same queries / services / ticketCaps as the website — no parallel business logic.
 */
import { and, eq, isNull } from "drizzle-orm";
import { amountError, isRealDate, rupeesToPaise } from "@/lib/utils";
import { db } from "@/db";
import { branches, customers, tickets, users } from "@/db/schema";
import { loginEmail } from "@/lib/login-id";
import { auth } from "@/lib/auth";
import { appUrl } from "@/lib/app-url";
import { NO_INFO, formatJobSheetNo, jobSheetToSlug, normalizeMobile, parseJobSheetNo, type TicketStage } from "@/lib/job-sheet";
import { labelCopies, layoutLabels, toTspl } from "@/lib/labels";
import { DESK_ROLES, STOCK_ROLES, type Role } from "@/lib/permissions";
import { resolvePeriod } from "@/lib/period";
import { clientIp, hashIp, rateLimit } from "@/lib/request";
import { actorFromUser, inScope, scopeOf, scopedBranches, ticketCaps, type Actor } from "../access";
import * as adminActions from "../actions/admin";
import * as inventoryActions from "../actions/inventory";
import * as ticketActions from "../actions/tickets";
import { purgeExpiredCredentials } from "../purge";
import { getAdminPulse, listStaff } from "../queries/admin";
import { getAnalytics } from "../queries/analytics";
import { listActiveBranches, listAllBranches } from "../queries/branches";
import { getCustomer, listCustomers } from "../queries/customers";
import { getFinance, listFinanceJobs, listToCollect } from "../queries/finance";
import { intakeOptions } from "../queries/intake";
import { getInventoryItem, groupInventory, inventoryForTicket, listInventory, listInventoryAudit, lowStockCount, traceProductCode } from "../queries/inventory";
import { labelDataFor, labelSpecFor, listLabelTemplates } from "../queries/labels";
import { getActionLog, getEscalations, getQaQueue, getStaffQueue, getTeamOverview, staffMember } from "../queries/manager";
import {
  getDeskDashboard,
  getTaggedInbox,
  getTechQueue,
  getTicketDetail,
  listTechnicians,
  listTickets,
  recentReveals,
  type TicketView,
} from "../queries/tickets";
import { searchWarranty } from "../queries/warranty";
import { findOrCreateDeviceModel, searchDeviceModels } from "../services/devices";
import { fitStockOnTicket, importInventoryCore, moveStockCore, StockError, stockInCore, writeOffCore } from "../services/inventory";
import { deleteLabelTemplateCore, saveLabelTemplateCore } from "../services/labels";
import { listNotifications, markNotificationsRead, unreadCount } from "../services/notifications";
import { claimTicketCore, createTicketCore } from "../services/tickets";
import { collectPaymentCore, moveStageCore, qaDecisionCore, setPartWarrantiesCore } from "../services/workflow";

/* ── plumbing ─────────────────────────────────────────────────────────── */

export class HttpError extends Error {
  constructor(public status: number, message: string, public errors?: Record<string, string[] | undefined>) {
    super(message);
  }
}
const json = (data: unknown, status = 200) => Response.json(data, { status });

type Ctx = { req: Request; actor: Actor; params: string[]; url: URL; body: () => Promise<Record<string, unknown>> };
type Handler = (c: Ctx) => Promise<Response>;
type Route = { method: string; pattern: string[]; roles?: readonly Role[]; handler: Handler };

const routes: Route[] = [];
const on = (method: string, path: string, roles: readonly Role[] | undefined, handler: Handler) =>
  routes.push({ method, pattern: path.split("/").filter(Boolean), roles, handler });

const DESK = DESK_ROLES; //        front desk, manager, admin
const STOCK = STOCK_ROLES; //      front desk, manager, admin: see, add, receive, import, move
const STOCK_ADMIN: Role[] = ["admin"]; // write off, hide, delete (managers edit details)
const SUPERVISORS: Role[] = ["manager", "admin"];
const ADMIN: Role[] = ["admin"];
const UUID = /^[0-9a-f-]{36}$/i;

/** JSON -> FormData with the same keys the web forms use (true -> "on", arrays repeat). */
function toForm(obj: Record<string, unknown>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === false) continue;
    // Lists of objects (the intake checklist) travel as JSON; plain lists repeat the key.
    if (Array.isArray(v) && v.some((x) => x && typeof x === "object")) f.set(k, JSON.stringify(v));
    else if (Array.isArray(v)) v.forEach((x) => f.append(k, String(x)));
    else if (v === true) f.set(k, "on");
    else if (typeof v === "object") f.set(k, JSON.stringify(v));
    else f.set(k, String(v));
  }
  return f;
}

/** Turn an ActionState into an HTTP response (400 with field errors on failure). */
function fromState(s: { ok: boolean; message?: string; errors?: Record<string, string[] | undefined> } | null | undefined, extra?: object) {
  if (!s) return json({ ok: true, ...extra });
  return s.ok ? json({ ok: true, message: s.message, ...extra }) : json({ ok: false, message: s.message, errors: s.errors }, 400);
}

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const strOrNull = (v: unknown) => str(v) || null;

async function actorFrom(req: Request): Promise<Actor | null> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session || session.user.banned) return null;
  return actorFromUser({
    id: session.user.id,
    name: session.user.name,
    role: session.user.role,
    branchId: (session.user.branchId as string | null | undefined) ?? null,
  });
}

async function me(actor: Actor) {
  const all = await listActiveBranches();
  const mine = all.filter((b) => inScope(actor, b.id)).map((b) => ({ id: b.id, name: b.name }));
  const branch = mine.find((b) => b.id === actor.branchId) ?? mine[0] ?? null;
  return { id: actor.id, name: actor.name, role: actor.role, branch, branches: mine, notifications: await unreadCount(actor.id) };
}

/** Ticket detail safe for the app: no ciphertext, no status key; caps tell the UI what to show. */
async function ticketPayload(actor: Actor, id: string) {
  if (!UUID.test(id)) throw new HttpError(404, "Job sheet not found.");
  const t = await getTicketDetail(id);
  if (!t) throw new HttpError(404, "Job sheet not found.");
  const caps = await ticketCaps(actor, t);
  if (!caps.view) throw new HttpError(404, "Job sheet not found.");
  const { devicePasswordEnc, securityPatternEnc, deviceAccountEnc, statusKey, ...rest } = t;
  const reveals = caps.revealCredentials ? await recentReveals(id) : [];
  return {
    ...rest,
    // The bill is front-desk business too.
    ...(actor.role === "technician" && { estimatedCost: null, finalAmount: null, advancePaid: 0, advanceMode: null, advanceReference: null }),
    customer: actor.role === "technician" ? { ...t.customer, notes: null } : t.customer,
    // Payments are front-desk business; technicians see the job, not the cash drawer.
    payments: caps.payment || actor.role !== "technician" ? t.payments : [],
    credentials: { hasPassword: !!devicePasswordEnc, hasPattern: !!securityPatternEnc, hasAccount: !!deviceAccountEnc, purged: !!t.credentialsPurgedAt, lastViewed: reveals[0] ?? null },
    statusUrl: caps.print ? `${appUrl()}/status/${jobSheetToSlug(t.jobSheetNo)}?k=${statusKey}` : null,
    caps,
  };
}

/** Load a ticket and check one capability, or 404 / 403. */
async function needCap(actor: Actor, id: string, cap: "parts" | "print" | "billing" | "payment" | "qa") {
  if (!UUID.test(id)) throw new HttpError(404, "Job sheet not found.");
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.id, id),
    columns: { id: true, branchId: true, assignedTechnicianId: true, closedAt: true, stage: true, brand: true, deviceType: true, model: true, deviceModelId: true },
  });
  if (!t) throw new HttpError(404, "Job sheet not found.");
  const caps = await ticketCaps(actor, t);
  if (!caps.view) throw new HttpError(404, "Job sheet not found.");
  if (!caps[cap]) throw new HttpError(403, "Your role can’t do that on this job.");
  return t;
}

function stockError(e: unknown, status = 409) {
  if (e instanceof StockError) return json({ ok: false, message: e.message }, status);
  throw e;
}

/* ── session ──────────────────────────────────────────────────────────── */

export async function signIn(req: Request) {
  if (!rateLimit(`m-signin:${hashIp(await clientIp())}`, 10, 5 * 60_000).ok) {
    return json({ ok: false, message: "Too many attempts. Please wait a few minutes." }, 429);
  }
  const { email, password } = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  if (!email || !password) return json({ ok: false, message: "Enter your login ID and password." }, 400);
  try {
    const r = await auth.api.signInEmail({ body: { email: loginEmail(email), password } });
    const u = r.user as { id: string; name: string; role?: string | null; branchId?: string | null };
    return json({ ok: true, token: r.token, me: await me(await actorFromUser(u)) });
  } catch (e) {
    const code = (e as { body?: { code?: string } })?.body?.code;
    if (code === "BANNED_USER") return json({ ok: false, message: "This account has been deactivated." }, 403);
    return json({ ok: false, message: "Incorrect email or password." }, 401);
  }
}

export async function signOut(req: Request) {
  await auth.api.signOut({ headers: req.headers }).catch(() => undefined);
  return json({ ok: true });
}

/* ── shared ───────────────────────────────────────────────────────────── */

on("GET", "me", undefined, async ({ actor }) => json(await me(actor)));

/** Technicians see the work, not the price. */
const noPrice = <T extends { estimatedCost: number | null }>(t: T) => ({ ...t, estimatedCost: null });

/** Role-shaped home screen in one round trip. */
on("GET", "home", undefined, async ({ actor }) => {
  const scope = scopeOf(actor);
  const notifications = await unreadCount(actor.id);
  if (actor.role === "technician") {
    const [queue, tagged] = await Promise.all([getTechQueue(actor.id, scope), getTaggedInbox(actor.id)]);
    return json({ kind: "bench", mine: queue.mine.map(noPrice), unassigned: queue.unassigned.map(noPrice), taggedUnread: tagged.filter((t) => !t.acknowledgedAt).length, notifications });
  }
  if (actor.role === "front_desk") {
    void purgeExpiredCredentials().catch(() => undefined);
    return json({ kind: "counter", ...(await getDeskDashboard(scope)), notifications });
  }
  if (actor.role === "manager") {
    const [desk, team, escalations, lowStock] = await Promise.all([getDeskDashboard(scope), getTeamOverview(scope), getEscalations(scope), lowStockCount(scope)]);
    return json({ kind: "team", ...desk, team, escalations, lowStock, notifications });
  }
  const [pulse, lowStock] = await Promise.all([getAdminPulse(), lowStockCount()]);
  return json({ kind: "pulse", ...pulse, lowStock, notifications });
});

/**
 * Scan or type anything printed on a job sheet: QR status URL, barcode, or a Job ID.
 * If the job is in the user's branch but not theirs to open, still say who has it.
 */
on("GET", "lookup", undefined, async ({ actor, url }) => {
  const code = (url.searchParams.get("code") ?? "").trim();
  const fromUrl = code.match(/\/status\/([^/?#]+)/)?.[1];
  const jobSheetNo = parseJobSheetNo(decodeURIComponent(fromUrl ?? code));
  if (!jobSheetNo) throw new HttpError(400, "That doesn’t look like a Job ID.");
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.jobSheetNo, jobSheetNo),
    columns: { id: true, branchId: true, assignedTechnicianId: true, closedAt: true, stage: true },
    with: { assignedTechnician: { columns: { name: true } } },
  });
  if (!t || !inScope(actor, t.branchId) && actor.role !== "technician") throw new HttpError(404, `No job ${jobSheetNo} that you can open.`);
  const assignedTo = t.assignedTechnician?.name ?? null;
  if (!(await ticketCaps(actor, t)).view) {
    if (actor.role === "technician" && inScope(actor, t.branchId)) {
      return json({ id: null, jobSheetNo, stage: t.stage, assignedTo, message: assignedTo ? `${jobSheetNo} is with ${assignedTo}.` : `${jobSheetNo} isn’t assigned yet.` });
    }
    throw new HttpError(404, `No job ${jobSheetNo} that you can open.`);
  }
  return json({ id: t.id, jobSheetNo, stage: t.stage, assignedTo });
});

on("GET", "tickets", undefined, async ({ actor, url }) => {
  const sp = url.searchParams;
  const q = sp.get("q") ?? "";
  const view = (sp.get("view") ?? "open") as TicketView;
  const extra = {
    brand: sp.get("brand") || undefined,
    from: sp.get("from") || undefined,
    to: sp.get("to") || undefined,
    balanceDue: sp.get("due") === "1",
  };
  if (actor.role === "technician") {
    return json(await listTickets({ q, view, ...extra, technicianId: actor.id, limit: 100 }));
  }
  return json(await listTickets({ q, view, branchIds: scopedBranches(actor, sp.get("branch")), ...extra, technicianId: sp.get("tech") || undefined, limit: 150 }));
});

on("GET", "tickets/:id", undefined, async ({ actor, params }) => json(await ticketPayload(actor, params[0])));

/**
 * Move a job along. Technicians must send a work log:
 *   { stage, note?, showCustomer?, workLog: { action, proof, itemId?, productCode? } }
 * A part picked in the work log is deducted from stock in the same transaction.
 */
on("POST", "tickets/:id/stage", undefined, async ({ actor, params, body }) => {
  const b = await body();
  const wl = (b.workLog ?? null) as Record<string, unknown> | null;
  const r = await moveStageCore(actor, params[0], {
    to: (strOrNull(b.stage) as TicketStage | null) ?? null,
    note: strOrNull(b.note),
    showCustomer: b.showCustomer === true,
    workLog: wl ? { action: str(wl.action), proof: str(wl.proof), itemId: strOrNull(wl.itemId) ?? undefined, productCode: strOrNull(wl.productCode) ?? undefined } : null,
  });
  return fromState(r);
});

/** QA desk: { result: "approved" | "rejected", checklist: [{key,result,note?}] | json, reason? } */
on("POST", "tickets/:id/qa", DESK, async ({ actor, params, body }) => {
  const b = await body();
  const result = b.result === "approved" ? "approved" : b.result === "rejected" ? "rejected" : null;
  if (!result) throw new HttpError(400, "Approve or reject.");
  const checklist = typeof b.checklist === "string" ? b.checklist : JSON.stringify(b.checklist ?? []);
  return fromState(await qaDecisionCore(actor, params[0], { result, checklist, reason: strOrNull(b.reason) }));
});

/** Payment: { mode: "upi", reference } or { mode: "cash", notes: { "500": 2, ... }, coins } */
on("POST", "tickets/:id/payment", DESK, async ({ actor, params, body }) => {
  const b = await body();
  const mode = b.mode === "upi" ? "upi" : b.mode === "cash" ? "cash" : null;
  if (!mode) throw new HttpError(400, "Choose UPI or Cash.");
  const notes = Object.fromEntries(Object.entries((b.notes ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Math.max(0, Math.floor(Number(v) || 0))]));
  const r = await collectPaymentCore(actor, params[0], { mode, reference: strOrNull(b.reference), notes, coins: b.coins == null ? null : Number(b.coins) });
  return fromState(r, r.ok ? { change: r.change ?? 0 } : undefined);
});

/** Per-part warranty in months: { parts: { [partId]: months } } */
on("POST", "tickets/:id/warranty", DESK, async ({ actor, params, body }) => {
  const b = await body();
  const months = Object.fromEntries(Object.entries((b.parts ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v) || 0]));
  await setPartWarrantiesCore(actor, params[0], months);
  return json({ ok: true, message: "Part warranties saved." });
});

on("POST", "tickets/:id/remarks", undefined, async ({ params, body }) => {
  const b = await body();
  return fromState(await ticketActions.addRemark(params[0], null, toForm({ ...b, tag: b.tags })));
});
on("POST", "tickets/:id/parts", undefined, async ({ params, body }) =>
  fromState(await ticketActions.addPart(params[0], null, toForm(await body()))),
);
on("DELETE", "tickets/:id/parts/:partId", undefined, async ({ params }) => {
  await ticketActions.removePart(params[0], params[1]);
  return json({ ok: true });
});
on("POST", "tickets/:id/reveal", undefined, async ({ params }) => {
  const r = await ticketActions.revealCredentials(params[0]);
  return r.error ? json({ ok: false, message: r.error }, 403) : json({ ok: true, password: r.password, pattern: r.pattern });
});
on("POST", "tickets/:id/claim", ["technician"], async ({ actor, params }) => {
  const ok = await claimTicketCore(actor, params[0]);
  return ok ? json({ ok: true }) : json({ ok: false, message: "Someone already picked this up." }, 409);
});
on("POST", "tickets/:id/assign", DESK, async ({ params, body }) =>
  fromState(await ticketActions.assignTechnician(params[0], null, toForm(await body()))),
);
on("POST", "tickets/:id/billing", DESK, async ({ params, body }) => {
  const { partWarranty, ...rest } = await body();
  const form = toForm(rest);
  for (const [id, m] of Object.entries((partWarranty ?? {}) as Record<string, unknown>)) form.set(`partWarranty.${id}`, String(m ?? ""));
  return fromState(await ticketActions.updateBilling(params[0], null, form));
});

on("POST", "tickets", DESK, async ({ actor, body }) => {
  const r = await createTicketCore(actor, toForm({ intent: "save", ...(await body()) }));
  if (!r.ok) return json(r, 400);
  return json({ ok: true, id: r.id, jobSheetNo: r.jobSheetNo });
});

/** Thermal label: ?format=tspl returns the raw printer program, otherwise the laid-out labels. */
on("GET", "tickets/:id/label", DESK, async ({ actor, params, url }) => {
  await needCap(actor, params[0], "print");
  const t = await getTicketDetail(params[0]);
  if (!t) throw new HttpError(404, "Job sheet not found.");
  const spec = await labelSpecFor(t.branchId, url.searchParams.get("template"), scopeOf(actor));
  const data = labelDataFor(t);
  const copies = Number(url.searchParams.get("copies")) || labelCopies(spec, t.deviceType);
  if (url.searchParams.get("format") === "tspl") {
    return new Response(toTspl(spec, data, copies), {
      headers: { "content-type": "text/plain; charset=us-ascii", "content-disposition": `attachment; filename="${t.jobSheetNo}.prn"` },
    });
  }
  return json({ spec, copies, pages: layoutLabels(spec, data) });
});

/* ── devices (shared by intake and inventory) ─────────────────────────── */

on("GET", "devices", undefined, async ({ url }) => json(await searchDeviceModels(url.searchParams.get("q") ?? "", 15)));
on("POST", "devices", DESK, async ({ actor, body }) => {
  const b = await body();
  try {
    const d = await findOrCreateDeviceModel(db, actor, { brand: str(b.brand), deviceType: str(b.deviceType), model: str(b.model) });
    return json({ ok: true, device: d });
  } catch (e) {
    return json({ ok: false, message: e instanceof Error ? e.message : "Couldn’t add the device." }, 400);
  }
});

/* ── notifications ────────────────────────────────────────────────────── */

on("GET", "notifications", undefined, async ({ actor }) =>
  json({ unread: await unreadCount(actor.id), items: await listNotifications(actor.id) }),
);
on("POST", "notifications/read", undefined, async ({ actor, body }) => {
  const { ids } = (await body()) as { ids?: unknown };
  await markNotificationsRead(actor.id, Array.isArray(ids) ? ids.map(String).filter((x) => UUID.test(x)) : undefined);
  return json({ ok: true });
});

/* ── warranty desk ────────────────────────────────────────────────────── */

on("GET", "warranty", DESK, async ({ actor, url }) => {
  const q = (url.searchParams.get("q") ?? "").trim();
  if (q.length < 3) return json([]);
  return json(await searchWarranty(q, scopeOf(actor)));
});

/* ── analytics ────────────────────────────────────────────────────────── */

on("GET", "analytics", SUPERVISORS, async ({ actor, url }) => {
  const sp = url.searchParams;
  const period = resolvePeriod(sp.get("period"), sp.get("from"), sp.get("to"));
  const branch = sp.get("branch");
  if (branch && branch !== "all" && !inScope(actor, branch)) throw new HttpError(403, "That branch isn’t yours.");
  return json(await getAnalytics(scopeOf(actor), period, branch && branch !== "all" ? branch : null));
});

/* ── supervision (manager + admin; the QA desk is open to the front desk too) ── */

on("GET", "qa", DESK, async ({ actor }) => {
  const rows = (await getQaQueue(scopeOf(actor))).map((r) => ({ ...r, mine: r.createdById === actor.id }));
  // Everyone sees every QA job in their branches; front desk gets the jobs they booked first.
  return json(actor.role === "front_desk" ? [...rows.filter((r) => r.mine), ...rows.filter((r) => !r.mine)] : rows);
});
on("GET", "manage/team", SUPERVISORS, async ({ actor }) => json(await getTeamOverview(scopeOf(actor))));
on("GET", "manage/escalations", SUPERVISORS, async ({ actor }) => json(await getEscalations(scopeOf(actor))));
on("GET", "manage/log", SUPERVISORS, async ({ actor, url }) => {
  const user = url.searchParams.get("user");
  return json(await getActionLog(scopeOf(actor), { userId: user || null, limit: 150 }));
});
on("GET", "manage/staff/:id", SUPERVISORS, async ({ actor, params }) => {
  const scope = scopeOf(actor);
  const member = await staffMember(params[0], scope);
  if (!member) throw new HttpError(404, "Not in your team.");
  const [queue, log] = await Promise.all([getStaffQueue(params[0], scope), getActionLog(scope, { userId: params[0], limit: 80 })]);
  return json({ member, queue, log });
});

/* ── inventory ────────────────────────────────────────────────────────── */

/** Parts picker for a job: stocked components in its branch, best device fit first. */
on("GET", "tickets/:id/stock", undefined, async ({ actor, params }) => {
  const t = await needCap(actor, params[0], "parts").catch((e) => {
    if (e instanceof HttpError && e.status === 403) return null;
    throw e;
  });
  return json(t ? await inventoryForTicket(t) : []);
});
on("POST", "tickets/:id/stock", undefined, async ({ actor, params, body }) => {
  const b = await body();
  try {
    const r = await fitStockOnTicket(actor, params[0], str(b.itemId), Number(b.quantity ?? 1), strOrNull(b.productCode));
    return json({ ok: true, message: `${r.name} added${r.codes.length ? ` (${r.codes.join(", ")})` : ""} · ${r.left} left in stock.`, left: r.left, codes: r.codes });
  } catch (e) {
    return stockError(e);
  }
});

const inventoryFilter = (actor: Actor, sp: URLSearchParams) => {
  const kind = sp.get("kind");
  const branch = sp.get("branch");
  return {
    q: sp.get("q") ?? "",
    branchIds: scopeOf(actor),
    branchId: branch && branch !== "all" ? branch : null,
    kind: kind === "device" || kind === "component" ? kind : null,
    category: sp.get("category") || null,
    deviceModelId: sp.get("device") || null,
    low: sp.get("low") === "1",
    includeInactive: sp.get("inactive") === "1",
  } as const;
};

/** Flat list, or ?grouped=1 for Category → Device → items. */
on("GET", "inventory", STOCK, async ({ actor, url }) => {
  const rows = await listInventory(inventoryFilter(actor, url.searchParams));
  return json(url.searchParams.get("grouped") === "1" ? groupInventory(rows) : rows);
});
on("GET", "inventory/trace", STOCK, async ({ actor, url }) => {
  const code = (url.searchParams.get("code") ?? "").trim();
  if (code.length < 3) return json([]);
  return json(await traceProductCode(code, scopeOf(actor)));
});
on("GET", "inventory/audit", STOCK, async ({ actor }) => json(await listInventoryAudit(scopeOf(actor), 200)));
on("POST", "inventory/import", STOCK, async ({ actor, body }) => {
  const b = await body();
  if (!Array.isArray(b.rows)) throw new HttpError(400, "Send the rows to import.");
  const branchId = strOrNull(b.branchId);
  if (branchId && !inScope(actor, branchId)) throw new HttpError(403, "That branch isn’t yours.");
  const r = await importInventoryCore(actor, b.rows as Record<string, unknown>[], branchId);
  return json(r, r.ok ? 200 : 400);
});
on("GET", "inventory/:id", STOCK, async ({ actor, params }) => {
  const item = UUID.test(params[0]) ? await getInventoryItem(params[0]) : null;
  if (!item || !inScope(actor, item.branchId)) throw new HttpError(404, "Item not found.");
  const moveTo = (await listActiveBranches()).filter((b) => b.id !== item.branchId).map((b) => ({ id: b.id, name: b.name }));
  return json({ ...item, moveTo, canEditDetails: actor.role === "admin" || actor.role === "manager", canEdit: actor.role === "admin" });
});
/** Move units: { toBranchId, quantity, productCodes?: string[], note? } */
on("POST", "inventory/:id/move", STOCK, async ({ actor, params, body }) => {
  const b = await body();
  if (!UUID.test(params[0])) throw new HttpError(404, "Item not found.");
  try {
    const r = await moveStockCore(actor, params[0], {
      toBranchId: str(b.toBranchId),
      quantity: Number(b.quantity ?? 0),
      productCodes: Array.isArray(b.productCodes) ? b.productCodes.map(String) : str(b.productCodes).split(/[\n,;]+/).map((c) => c.trim()).filter(Boolean),
      note: strOrNull(b.note),
    });
    return json({ ok: true, message: `Moved ${r.moved} to ${r.toBranch} · ${r.left} left here.`, ...r });
  } catch (e) {
    return stockError(e, 400);
  }
});
on("POST", "inventory", STOCK, async ({ body }) => {
  const r = await inventoryActions.saveInventoryItemCore(null, toForm(await body()));
  return fromState(r, r?.id ? { id: r.id } : undefined);
});
/** Partial edit: unspecified fields keep their current values (prices in rupees). */
on("PATCH", "inventory/:id", SUPERVISORS, async ({ actor, params, body }) => {
  const cur = UUID.test(params[0]) ? await getInventoryItem(params[0]) : null;
  if (!cur || !inScope(actor, cur.branchId)) throw new HttpError(404, "Item not found.");
  const p2r = (p: number | null) => (p == null ? "" : String(p / 100));
  const merged = {
    branchId: cur.branchId, kind: cur.kind, name: cur.name, category: cur.category, brand: cur.brand ?? "",
    deviceModelId: cur.deviceModelId ?? "", compatibleWith: cur.compatibleWith ?? "", grade: cur.grade ?? "", sku: cur.sku ?? "",
    location: cur.location ?? "", costPrice: p2r(cur.costPrice), sellPrice: p2r(cur.sellPrice), reorderLevel: String(cur.reorderLevel),
    notes: cur.notes ?? "",
    ...(await body()),
  };
  return fromState(await inventoryActions.saveInventoryItemCore(params[0], toForm(merged)));
});
/** Stock in: { quantity, batchNo, supplier?, purchaseDate? (yyyy-mm-dd), warrantyMonths?, costPrice? (₹), productCodes?: string[], note? } */
on("POST", "inventory/:id/receive", STOCK, async ({ actor, params, body }) => {
  const b = await body();
  const date = str(b.purchaseDate);
  const badCost = amountError(str(b.costPrice));
  if (badCost) return json({ ok: false, message: badCost, errors: { costPrice: [badCost] } }, 400);
  if (date && !isRealDate(date)) return json({ ok: false, message: "That purchase date isn’t on the calendar.", errors: { purchaseDate: ["Check the date."] } }, 400);
  try {
    const r = await stockInCore(actor, params[0], {
      quantity: Number(b.quantity),
      batchNo: str(b.batchNo),
      supplier: strOrNull(b.supplier),
      purchaseDate: date ? new Date(`${date}T12:00:00+05:30`) : null,
      warrantyMonths: b.warrantyMonths == null || b.warrantyMonths === "" ? null : Number(b.warrantyMonths),
      costPrice: rupeesToPaise(str(b.costPrice)),
      productCodes: Array.isArray(b.productCodes) ? b.productCodes.map(String).filter(Boolean) : str(b.productCodes).split(/[\n,;]+/).map((c) => c.trim()).filter(Boolean),
      note: strOrNull(b.note),
    });
    return json({ ok: true, message: `Received · now ${r.quantity} in stock.`, quantity: r.quantity, codes: r.codes });
  } catch (e) {
    return stockError(e, 400);
  }
});
on("POST", "inventory/:id/write-off", STOCK_ADMIN, async ({ actor, params, body }) => {
  const b = await body();
  const note = str(b.note).trim() || NO_INFO;
  try {
    const after = await writeOffCore(actor, params[0], Math.abs(Number(b.quantity)), note);
    return json({ ok: true, message: `Now ${after} in stock.`, quantity: after });
  } catch (e) {
    return stockError(e, 400);
  }
});
on("POST", "inventory/:id/active", STOCK_ADMIN, async ({ params, body }) => {
  const { active } = (await body()) as { active?: boolean };
  return fromState(await inventoryActions.setInventoryActive(params[0], active !== false));
});

/* ── labels ───────────────────────────────────────────────────────────── */

on("GET", "labels", DESK, async ({ actor }) => json(await listLabelTemplates(scopeOf(actor))));
on("POST", "labels", SUPERVISORS, async ({ actor, body }) => {
  const r = await saveLabelTemplateCore(actor, null, toForm(await body()));
  return fromState(r, r?.id ? { id: r.id } : undefined);
});
on("PUT", "labels/:id", SUPERVISORS, async ({ actor, params, body }) => fromState(await saveLabelTemplateCore(actor, params[0], toForm(await body()))));
on("DELETE", "labels/:id", SUPERVISORS, async ({ actor, params }) => fromState(await deleteLabelTemplateCore(actor, params[0])));

/* ── people ───────────────────────────────────────────────────────────── */

on("GET", "technicians", undefined, async ({ actor }) => json(await listTechnicians(scopeOf(actor))));

on("GET", "tagged", ["technician"], async ({ actor }) => json(await getTaggedInbox(actor.id)));
on("POST", "tags/:id/ack", ["technician"], async ({ params, body }) => {
  const { accept } = (await body()) as { accept?: boolean };
  await ticketActions.acknowledgeTag(params[0], accept !== false);
  return json({ ok: true });
});

/* ── front desk ───────────────────────────────────────────────────────── */

on("GET", "intake-options", DESK, async ({ actor }) => json(await intakeOptions(actor)));
on("GET", "customers", DESK, async ({ url }) => json(await listCustomers(url.searchParams.get("q") ?? "", 100)));
on("GET", "customers/by-mobile/:mobile", DESK, async ({ params }) => {
  const mobile = normalizeMobile(params[0]);
  if (mobile.length !== 10) return json(null);
  const c = await db.query.customers.findFirst({
    where: and(eq(customers.mobile, mobile), isNull(customers.deletedAt)),
    columns: { id: true },
  });
  return json(c ? await ticketActions.findCustomerByMobile(mobile) : null);
});
on("GET", "customers/:id", DESK, async ({ actor, params }) => {
  const c = UUID.test(params[0]) ? await getCustomer(params[0]) : null;
  if (!c) throw new HttpError(404, "Customer not found.");
  // A customer may visit several branches, but their jobs stay with the branch that has them.
  return json({ ...c, tickets: c.tickets.filter((t) => inScope(actor, t.branchId)) });
});

/* ── admin ────────────────────────────────────────────────────────────── */

on("GET", "admin/pulse", ADMIN, async () => json(await getAdminPulse()));
/** Finance: same numbers as /admin/finance on the web, plus the call list and recent deliveries. */
on("GET", "admin/finance", ADMIN, async ({ url }) => {
  const sp = url.searchParams;
  const period = resolvePeriod(sp.get("period"), sp.get("from"), sp.get("to"));
  const f = { period, branchId: sp.get("branch") || null, technicianId: sp.get("tech") || null, q: sp.get("q") ?? "" };
  const [data, collect, jobs] = await Promise.all([getFinance(f), listToCollect(f), listFinanceJobs(f, 40)]);
  return json({ ...data, collect, jobs });
});
on("GET", "admin/staff", ADMIN, async () => json(await listStaff()));
/** Create: { name, email, phone?, role: front_desk|technician|manager, branchIds: [primary, ...], password } */
on("POST", "admin/staff", ADMIN, async ({ body }) => {
  const r = await adminActions.createStaffCore(toForm(await body()));
  return fromState(r, r?.id ? { id: r.id } : undefined);
});
/** Partial edit; unspecified fields keep their values. */
on("PATCH", "admin/staff/:id", ADMIN, async ({ params, body }) => {
  const cur = await db.query.users.findFirst({ where: eq(users.id, params[0]), columns: { name: true, email: true, phone: true, role: true } });
  if (!cur) throw new HttpError(404, "Staff member not found.");
  const list = await listStaff();
  const branchIds = list.find((u) => u.id === params[0])?.branchIds ?? [];
  const merged = { name: cur.name, email: cur.email, phone: cur.phone ?? "", role: cur.role, branchIds, ...(await body()) };
  return fromState(await adminActions.updateStaff(params[0], null, toForm(merged)));
});
on("POST", "admin/staff/:id/active", ADMIN, async ({ params, body }) => {
  const { active } = (await body()) as { active?: boolean };
  return fromState(await adminActions.setStaffActive(params[0], active !== false));
});
on("POST", "admin/staff/:id/password", ADMIN, async ({ params, body }) =>
  fromState(await adminActions.resetStaffPassword(params[0], null, toForm(await body()))),
);
on("GET", "admin/branches", ADMIN, async () => {
  const list = await listAllBranches();
  return json(list.map((b) => ({ ...b, nextJobSheetNo: formatJobSheetNo(b.jobSheetPrefix, b.jobSheetNextSeq) })));
});
/** Partial update: unspecified fields keep their current values. */
on("PATCH", "admin/branches/:id", ADMIN, async ({ params, body }) => {
  const current = await db.query.branches.findFirst({ where: eq(branches.id, params[0]) });
  if (!current) throw new HttpError(404, "Branch not found.");
  const merged = { ...current, ...(await body()) } as Record<string, unknown>;
  const { id: _id, createdAt: _c, updatedAt: _u, ...fields } = merged;
  void _id; void _c; void _u;
  return fromState(await adminActions.saveBranch(params[0], null, toForm(fields)));
});
on("GET", "branches", undefined, async ({ actor }) => json((await listActiveBranches()).filter((b) => inScope(actor, b.id))));

/* ── dispatch ─────────────────────────────────────────────────────────── */

function match(route: Route, method: string, parts: string[]) {
  if (route.method !== method || route.pattern.length !== parts.length) return null;
  const params: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = route.pattern[i];
    if (p.startsWith(":")) params.push(decodeURIComponent(parts[i]));
    else if (p !== parts[i]) return null;
  }
  return params;
}

export async function dispatch(req: Request, parts: string[]): Promise<Response> {
  const method = req.method.toUpperCase();
  if (parts.length === 1 && parts[0] === "session") {
    if (method === "POST") return signIn(req);
    if (method === "DELETE") return signOut(req);
  }

  let route: Route | undefined;
  let params: string[] | null = null;
  for (const r of routes) {
    params = match(r, method, parts);
    if (params) {
      route = r;
      break;
    }
  }
  if (!route || !params) return json({ ok: false, message: "Not found." }, 404);

  const actor = await actorFrom(req);
  if (!actor) return json({ ok: false, message: "Please sign in again." }, 401);
  if (route.roles && !route.roles.includes(actor.role)) return json({ ok: false, message: "Your role can’t do that." }, 403);

  let cached: Record<string, unknown> | undefined;
  const body = async () => (cached ??= ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
  try {
    return await route.handler({ req, actor, params, url: new URL(req.url), body });
  } catch (e) {
    if (e instanceof HttpError) return json({ ok: false, message: e.message, errors: e.errors }, e.status);
    const digest = (e as { digest?: string })?.digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return json({ ok: false, message: "Your role can’t do that." }, 403);
    if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;404")) return json({ ok: false, message: "Not found." }, 404);
    console.error("[api/m]", method, parts.join("/"), e);
    return json({ ok: false, message: e instanceof Error ? e.message : "Something went wrong." }, 500);
  }
}
