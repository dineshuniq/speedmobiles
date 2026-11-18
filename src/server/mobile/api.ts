import "server-only";
/**
 * JSON API for the Speed Mobiles staff app (Expo, Android + iOS).
 *   Auth:   POST /api/m/session {email,password} -> { token, me }   then  Authorization: Bearer <token>
 *   Every handler resolves the actor from the session, enforces the role, and reuses the
 *   same queries / actions / ticketCaps as the website — no parallel business logic.
 */
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { branches, customers, tickets } from "@/db/schema";
import { auth } from "@/lib/auth";
import { appUrl } from "@/lib/app-url";
import { jobSheetToSlug, normalizeMobile, parseJobSheetNo } from "@/lib/job-sheet";
import type { Role } from "@/lib/permissions";
import { clientIp, hashIp, rateLimit } from "@/lib/request";
import { formatJobSheetNo } from "@/lib/job-sheet";
import { ticketCaps, type Actor } from "../access";
import * as adminActions from "../actions/admin";
import * as ticketActions from "../actions/tickets";
import { resolvePeriod } from "@/lib/period";
import { getAdminPulse, listStaff } from "../queries/admin";
import { getFinance, listFinanceJobs, listToCollect } from "../queries/finance";
import { listActiveBranches, listAllBranches } from "../queries/branches";
import { getCustomer, listCustomers } from "../queries/customers";
import { intakeOptions } from "../queries/intake";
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
import { purgeExpiredCredentials } from "../purge";
import * as inventoryActions from "../actions/inventory";
import { getInventoryItem, inventoryForTicket, listInventory, lowStockCount } from "../queries/inventory";
import { adjustStockCore, fitStockOnTicket, StockError } from "../services/inventory";
import { claimTicketCore, createTicketCore } from "../services/tickets";

/* ── plumbing ─────────────────────────────────────────────────────────── */

export class HttpError extends Error {
  constructor(public status: number, message: string, public errors?: Record<string, string[] | undefined>) {
    super(message);
  }
}
const json = (data: unknown, status = 200) => Response.json(data, { status });

type Ctx = { req: Request; actor: Actor; params: string[]; url: URL; body: () => Promise<Record<string, unknown>> };
type Handler = (c: Ctx) => Promise<Response>;
type Route = { method: string; pattern: string[]; roles?: Role[]; handler: Handler };

const routes: Route[] = [];
const on = (method: string, path: string, roles: Role[] | undefined, handler: Handler) =>
  routes.push({ method, pattern: path.split("/").filter(Boolean), roles, handler });

const STAFF_DESK: Role[] = ["front_desk", "admin"];
const ADMIN: Role[] = ["admin"];

/** JSON -> FormData with the same keys the web forms use (true -> "on", arrays repeat). */
function toForm(obj: Record<string, unknown>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === false) continue;
    if (Array.isArray(v)) v.forEach((x) => f.append(k, String(x)));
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

async function actorFrom(req: Request): Promise<Actor | null> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session || session.user.banned) return null;
  return {
    id: session.user.id,
    name: session.user.name,
    role: session.user.role as Role,
    branchId: (session.user.branchId as string | null | undefined) ?? null,
  };
}

async function me(actor: Actor) {
  const branch = actor.branchId
    ? await db.query.branches.findFirst({ where: eq(branches.id, actor.branchId), columns: { id: true, name: true } })
    : null;
  return { id: actor.id, name: actor.name, role: actor.role, branch };
}

/** Ticket detail safe for the app: no ciphertext, no status key; caps tell the UI what to show. */
async function ticketPayload(actor: Actor, id: string) {
  const t = await getTicketDetail(id);
  if (!t) throw new HttpError(404, "Job sheet not found.");
  const caps = await ticketCaps(actor, t);
  if (!caps.view) throw new HttpError(404, "Job sheet not found.");
  const { devicePasswordEnc, securityPatternEnc, statusKey, ...rest } = t;
  const reveals = caps.revealCredentials ? await recentReveals(id) : [];
  return {
    ...rest,
    customer: actor.role === "technician" ? { ...t.customer, notes: null } : t.customer,
    credentials: { hasPassword: !!devicePasswordEnc, hasPattern: !!securityPatternEnc, purged: !!t.credentialsPurgedAt, lastViewed: reveals[0] ?? null },
    statusUrl: caps.print ? `${appUrl()}/status/${jobSheetToSlug(t.jobSheetNo)}?k=${statusKey}` : null,
    caps,
  };
}

/* ── session ──────────────────────────────────────────────────────────── */

export async function signIn(req: Request) {
  if (!rateLimit(`m-signin:${hashIp(await clientIp())}`, 10, 5 * 60_000).ok) {
    return json({ ok: false, message: "Too many attempts. Please wait a few minutes." }, 429);
  }
  const { email, password } = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  if (!email || !password) return json({ ok: false, message: "Enter your email and password." }, 400);
  try {
    const r = await auth.api.signInEmail({ body: { email: email.trim().toLowerCase(), password } });
    const actor: Actor = {
      id: r.user.id,
      name: r.user.name,
      role: (r.user as { role?: Role }).role ?? "technician",
      branchId: (r.user as { branchId?: string | null }).branchId ?? null,
    };
    return json({ ok: true, token: r.token, me: await me(actor) });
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

/** Role-shaped home screen in one round trip. */
on("GET", "home", undefined, async ({ actor }) => {
  if (actor.role === "technician") {
    const [queue, tagged] = await Promise.all([getTechQueue(actor.id, actor.branchId), getTaggedInbox(actor.id)]);
    return json({ kind: "bench", mine: queue.mine, unassigned: queue.unassigned, taggedUnread: tagged.filter((t) => !t.acknowledgedAt).length });
  }
  if (actor.role === "front_desk") {
    void purgeExpiredCredentials().catch(() => undefined);
    return json({ kind: "counter", ...(await getDeskDashboard(actor.branchId)) });
  }
  const [pulse, lowStock] = await Promise.all([getAdminPulse(), lowStockCount()]);
  return json({ kind: "pulse", ...pulse, lowStock });
});

/** Scan or type anything printed on a job sheet: QR status URL, barcode, or "S1800002026/1767". */
on("GET", "lookup", undefined, async ({ actor, url }) => {
  const code = (url.searchParams.get("code") ?? "").trim();
  const fromUrl = code.match(/\/status\/([^/?#]+)/)?.[1];
  const jobSheetNo = parseJobSheetNo(decodeURIComponent(fromUrl ?? code));
  if (!jobSheetNo) throw new HttpError(400, "That doesn’t look like a job sheet number.");
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.jobSheetNo, jobSheetNo),
    columns: { id: true, branchId: true, assignedTechnicianId: true, closedAt: true },
  });
  if (!t || !(await ticketCaps(actor, t)).view) throw new HttpError(404, `No job sheet ${jobSheetNo} that you can open.`);
  return json({ id: t.id, jobSheetNo });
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
  const branchParam = sp.get("branch");
  const branchId = branchParam === "all" ? null : (branchParam ?? (actor.role === "front_desk" ? actor.branchId : null));
  return json(await listTickets({ q, view, branchId, ...extra, technicianId: sp.get("tech") || undefined, limit: 150 }));
});

on("GET", "tickets/:id", undefined, async ({ actor, params }) => json(await ticketPayload(actor, params[0])));

on("POST", "tickets/:id/stage", undefined, async ({ params, body }) =>
  fromState(await ticketActions.setStage(params[0], null, toForm(await body()))),
);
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
on("POST", "tickets/:id/assign", STAFF_DESK, async ({ params, body }) =>
  fromState(await ticketActions.assignTechnician(params[0], null, toForm(await body()))),
);
on("POST", "tickets/:id/billing", STAFF_DESK, async ({ params, body }) =>
  fromState(await ticketActions.updateBilling(params[0], null, toForm(await body()))),
);
on("POST", "tickets/:id/invoice", STAFF_DESK, async ({ params }) => fromState(await ticketActions.issueInvoice(params[0])));

on("POST", "tickets", STAFF_DESK, async ({ actor, body }) => {
  const r = await createTicketCore(actor, toForm({ intent: "save", ...(await body()) }));
  if (!r.ok) return json(r, 400);
  return json({ ok: true, id: r.id, jobSheetNo: r.jobSheetNo });
});

/* ── inventory ────────────────────────────────────────────────────────── */

/** Parts picker for a job: stocked components in its branch, best device fit first. */
on("GET", "tickets/:id/stock", undefined, async ({ actor, params }) => {
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.id, params[0]),
    columns: { id: true, branchId: true, assignedTechnicianId: true, closedAt: true, brand: true, deviceType: true, model: true },
  });
  if (!t) throw new HttpError(404, "Job sheet not found.");
  if (!(await ticketCaps(actor, t)).parts) return json([]);
  return json(await inventoryForTicket(t));
});
on("POST", "tickets/:id/stock", undefined, async ({ actor, params, body }) => {
  const { itemId, quantity } = (await body()) as { itemId?: string; quantity?: number };
  try {
    const r = await fitStockOnTicket(actor, params[0], String(itemId ?? ""), Number(quantity ?? 1));
    return json({ ok: true, message: `${r.name} added · ${r.left} left in stock.`, left: r.left });
  } catch (e) {
    if (e instanceof StockError) return json({ ok: false, message: e.message }, 409);
    throw e;
  }
});

on("GET", "admin/inventory", ADMIN, async ({ url }) => {
  const sp = url.searchParams;
  const kind = sp.get("kind");
  return json(
    await listInventory({
      q: sp.get("q") ?? "",
      branchId: sp.get("branch") && sp.get("branch") !== "all" ? sp.get("branch") : null,
      kind: kind === "device" || kind === "component" ? kind : null,
      low: sp.get("low") === "1",
      includeInactive: sp.get("inactive") === "1",
    }),
  );
});
on("GET", "admin/inventory/:id", ADMIN, async ({ params }) => {
  const item = await getInventoryItem(params[0]);
  if (!item) throw new HttpError(404, "Item not found.");
  return json(item);
});
on("POST", "admin/inventory", ADMIN, async ({ body }) => {
  const r = await inventoryActions.saveInventoryItemCore(null, toForm(await body()));
  return fromState(r, r?.id ? { id: r.id } : undefined);
});
/** Partial edit: unspecified fields keep their current values (prices in rupees). */
on("PATCH", "admin/inventory/:id", ADMIN, async ({ params, body }) => {
  const cur = await getInventoryItem(params[0]);
  if (!cur) throw new HttpError(404, "Item not found.");
  const p2r = (p: number | null) => (p == null ? "" : String(p / 100));
  const merged = {
    branchId: cur.branchId, kind: cur.kind, name: cur.name, category: cur.category, brand: cur.brand ?? "",
    compatibleWith: cur.compatibleWith ?? "", grade: cur.grade ?? "", sku: cur.sku ?? "", location: cur.location ?? "",
    costPrice: p2r(cur.costPrice), sellPrice: p2r(cur.sellPrice), reorderLevel: String(cur.reorderLevel), notes: cur.notes ?? "",
    ...(await body()),
  };
  return fromState(await inventoryActions.saveInventoryItemCore(params[0], toForm(merged)));
});
on("POST", "admin/inventory/:id/adjust", ADMIN, async ({ actor, params, body }) => {
  const b = (await body()) as { change?: number; reason?: string; note?: string };
  const reason = b.reason === "adjustment" ? "adjustment" : "stock_in";
  try {
    const after = await adjustStockCore(actor, params[0], Number(b.change), reason, b.note?.trim() || null);
    return json({ ok: true, message: `Now ${after} in stock.`, quantity: after });
  } catch (e) {
    if (e instanceof StockError) return json({ ok: false, message: e.message }, 400);
    throw e;
  }
});
on("POST", "admin/inventory/:id/active", ADMIN, async ({ params, body }) => {
  const { active } = (await body()) as { active?: boolean };
  return fromState(await inventoryActions.setInventoryActive(params[0], active !== false));
});

on("GET", "technicians", undefined, async () => json(await listTechnicians()));

on("GET", "tagged", ["technician"], async ({ actor }) => json(await getTaggedInbox(actor.id)));
on("POST", "tags/:id/ack", ["technician"], async ({ params, body }) => {
  const { accept } = (await body()) as { accept?: boolean };
  await ticketActions.acknowledgeTag(params[0], accept !== false);
  return json({ ok: true });
});

/* ── front desk ───────────────────────────────────────────────────────── */

on("GET", "intake-options", STAFF_DESK, async ({ actor }) => json(await intakeOptions(actor)));
on("GET", "customers", STAFF_DESK, async ({ url }) => json(await listCustomers(url.searchParams.get("q") ?? "", 100)));
on("GET", "customers/by-mobile/:mobile", STAFF_DESK, async ({ params }) => {
  const mobile = normalizeMobile(params[0]);
  if (mobile.length !== 10) return json(null);
  const c = await db.query.customers.findFirst({
    where: and(eq(customers.mobile, mobile), isNull(customers.deletedAt)),
    columns: { id: true },
  });
  return json(c ? await ticketActions.findCustomerByMobile(mobile) : null);
});
on("GET", "customers/:id", STAFF_DESK, async ({ params }) => {
  const c = await getCustomer(params[0]);
  if (!c) throw new HttpError(404, "Customer not found.");
  return json(c);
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
on("POST", "admin/staff", ADMIN, async ({ body }) => {
  const r = await adminActions.createStaffCore(toForm(await body()));
  return fromState(r, r?.id ? { id: r.id } : undefined);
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
on("GET", "branches", undefined, async () => json(await listActiveBranches()));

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
