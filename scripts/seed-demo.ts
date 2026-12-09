/**
 * Local demo data: staff for each role + a spread of job sheets across stages.
 *   npm run db:seed:demo        (run after db:seed)
 * Staff passwords come from SEED_STAFF_PASSWORD in .env. Skips if tickets exist.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as s from "../src/db/schema";
import { databaseUrl } from "../src/db/url";
import { encryptSecret, generateStatusKey } from "../src/lib/crypto-core";
import { PRE_REPAIR_CHECKS, formatJobSheetNo, type ChecklistEntry, type TicketStage } from "../src/lib/job-sheet";

const client = postgres(databaseUrl("migrate"), { max: 1, prepare: false });
const db = drizzle(client, { schema: s });

const H = 3_600_000;
const ago = (h: number) => new Date(Date.now() - h * H);
const inDays = (d: number) => new Date(Date.now() + d * 24 * H);
const checklist = (bad: string[] = [], untested: string[] = []): ChecklistEntry[] =>
  PRE_REPAIR_CHECKS.map((c) => ({ ...c, result: bad.includes(c.key) ? "not_working" : untested.includes(c.key) ? "not_tested" : "working" }));

async function main() {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(s.tickets);
  if (n > 0) return console.log("Tickets already exist — skipping demo seed.");
  const password = process.env.SEED_STAFF_PASSWORD;
  if (!password) throw new Error("Set SEED_STAFF_PASSWORD in .env");

  const tbm = (await db.query.branches.findFirst({ where: eq(s.branches.name, "Tambaram") }))!;
  const plv = (await db.query.branches.findFirst({ where: eq(s.branches.name, "Pallavaram") }))!;
  const hash = await hashPassword(password);

  const staff = [
    { key: "deskT", name: "Priya Shankar", email: "desk.tambaram@speedmobiles.local", role: "front_desk", branchId: tbm.id },
    { key: "deskP", name: "Divya Mohan", email: "desk.pallavaram@speedmobiles.local", role: "front_desk", branchId: plv.id },
    { key: "arun", name: "Arun Kumar", email: "arun@speedmobiles.local", role: "technician", branchId: tbm.id },
    { key: "vignesh", name: "Vignesh Raj", email: "vignesh@speedmobiles.local", role: "technician", branchId: tbm.id },
    { key: "suresh", name: "Suresh Pandian", email: "suresh@speedmobiles.local", role: "technician", branchId: plv.id },
    { key: "kavya", name: "Kavya Ramesh", email: "manager@speedmobiles.local", role: "manager", branchId: tbm.id },
  ] as const;
  const id: Record<string, string> = {};
  for (const u of staff) {
    id[u.key] = randomUUID();
    await db.insert(s.users).values({ id: id[u.key], name: u.name, email: u.email, role: u.role, branchId: u.branchId, emailVerified: true });
    await db.insert(s.accounts).values({ id: randomUUID(), userId: id[u.key], accountId: id[u.key], providerId: "credential", password: hash });
    await db.insert(s.userBranches).values({ userId: id[u.key], branchId: u.branchId });
  }
  // The demo manager supervises both branches.
  await db.insert(s.userBranches).values({ userId: id.kavya, branchId: plv.id });

  const customers: Record<string, string> = {};
  async function customer(name: string, mobile: string, branchId: string) {
    if (customers[mobile]) return customers[mobile];
    const [c] = await db.insert(s.customers).values({ name, mobile, firstBranchId: branchId, createdById: id.deskT }).returning({ id: s.customers.id });
    return (customers[mobile] = c.id);
  }

  type Demo = {
    branch: typeof tbm;
    cust: [string, string];
    device: [string, string, string];
    problem: string;
    stage: TicketStage;
    receivedH: number;
    est: number;
    tech?: string;
    password?: string;
    pattern?: string;
    serial?: string;
    config?: string;
    bad?: string[];
    untested?: string[];
    expectedD?: number;
    warranty?: number;
    final?: number;
    viewedH?: number;
    views?: number;
    remark?: string;
  };

  const demos: Demo[] = [
    { branch: tbm, cust: ["Mr Karthick", "9840012345"], device: ["Apple", "iPhone", "13"], problem: "Hearing speaker", stage: "done", receivedH: 26, est: 3800, tech: "arun", password: "3366", bad: ["receiver"], warranty: 3, viewedH: 0.6, views: 3, remark: "Earpiece speaker replaced and tested on calls. Ready for pickup." },
    { branch: tbm, cust: ["Ms Lakshmi", "9790023456"], device: ["Apple", "iPhone", "SE2020"], problem: "Battery Replacement", stage: "in_repair", receivedH: 5, est: 3200, tech: "vignesh", password: "011955", expectedD: 1, viewedH: 2.5, views: 1 },
    { branch: tbm, cust: ["Mr Rahul", "9884034567"], device: ["Samsung", "Phone", "Galaxy S21"], problem: "Screen cracked, touch not working on the lower half", stage: "awaiting_approval", receivedH: 30, est: 9500, tech: "arun", pattern: "1-4-7-8-9", bad: ["touch"], expectedD: 2, viewedH: 20, views: 2, remark: "Display assembly needs replacement — estimate updated to ₹9,500. Please confirm to proceed." },
    { branch: tbm, cust: ["Mrs Fathima", "9445045678"], device: ["Apple", "iPad", "Air 4"], problem: "Not charging", stage: "received", receivedH: 1, est: 2500, bad: ["charging"], untested: ["face_id"], expectedD: 2 },
    { branch: tbm, cust: ["Mr Senthil", "9600056789"], device: ["OnePlus", "Phone", "9R"], problem: "Water damage — phone fell in a bucket", stage: "diagnosing", receivedH: 20, est: 4000, tech: "vignesh", untested: ["touch", "face_id", "main_camera", "front_camera", "speaker", "mic", "charging", "receiver"], expectedD: 3 },
    { branch: tbm, cust: ["Mr Karthick", "9840012345"], device: ["Apple", "MacBook", "Air M1"], problem: "Some keyboard keys not working", stage: "awaiting_parts", receivedH: 50, est: 6500, tech: "arun", config: "8 GB · 256 GB · Space Grey", untested: ["face_id"], expectedD: 4 },
    { branch: tbm, cust: ["Ms Anitha", "9500067890"], device: ["Apple", "iPhone", "12"], problem: "Back glass replacement", stage: "delivered", receivedH: 70, est: 4500, final: 4500, tech: "vignesh", password: "2580", warranty: 6 },
    { branch: plv, cust: ["Mr Mohan", "9381078901"], device: ["Xiaomi", "Phone", "Redmi Note 12"], problem: "Charging port loose", stage: "in_repair", receivedH: 8, est: 1200, tech: "suresh", pattern: "3-2-1-4-7", bad: ["charging"], expectedD: 1 },
  ];

  for (const d of demos) {
    const [b] = await db
      .update(s.branches)
      .set({ jobSheetNextSeq: sql`${s.branches.jobSheetNextSeq} + 1` })
      .where(eq(s.branches.id, d.branch.id))
      .returning({ prefix: s.branches.jobSheetPrefix, seq: sql<number>`${s.branches.jobSheetNextSeq} - 1` });
    const receivedAt = ago(d.receivedH);
    const closed = d.stage === "delivered";
    const doneAt = d.stage === "done" || closed ? ago(Math.max(0.5, d.receivedH - 20)) : null;
    const deliveredAt = closed ? ago(24) : null;
    const desk = d.branch.id === tbm.id ? id.deskT : id.deskP;
    const [t] = await db
      .insert(s.tickets)
      .values({
        jobSheetNo: formatJobSheetNo(b.prefix, b.seq),
        jobSheetSeq: b.seq,
        branchId: d.branch.id,
        statusKey: generateStatusKey(),
        receivedAt,
        customerId: await customer(d.cust[0], d.cust[1], d.branch.id),
        brand: d.device[0],
        deviceType: d.device[1],
        model: d.device[2],
        serialNumber: d.serial ?? null,
        productConfiguration: d.config ?? null,
        condition: "On condition",
        devicePasswordEnc: encryptSecret(d.password),
        securityPatternEnc: encryptSecret(d.pattern),
        problemReported: d.problem,
        preRepairChecklist: checklist(d.bad, d.untested),
        termsAcknowledgedAt: receivedAt,
        expectedDeliveryAt: d.expectedD ? inDays(d.expectedD) : null,
        stage: d.stage,
        assignedTechnicianId: d.tech ? id[d.tech] : null,
        createdById: desk,
        estimatedCost: d.est * 100,
        finalAmount: d.final ? d.final * 100 : null,
        warrantyMonths: d.warranty ?? null,
        warrantyExpiresAt: deliveredAt && d.warranty ? new Date(deliveredAt.getTime() + d.warranty * 30 * 24 * H) : null,
        doneAt,
        deliveredAt,
        closedAt: deliveredAt,
        lastCustomerViewAt: d.viewedH ? ago(d.viewedH) : null,
        customerViewCount: d.views ?? 0,
        createdAt: receivedAt,
      })
      .returning({ id: s.tickets.id, jobSheetNo: s.tickets.jobSheetNo });

    await db.insert(s.ticketEvents).values({ ticketId: t.id, type: "created", visibility: "customer", toStage: "received", body: `Job sheet ${t.jobSheetNo} created`, authorId: desk, createdAt: receivedAt });
    if (d.tech) {
      await db.insert(s.ticketEvents).values({ ticketId: t.id, type: "assignment", body: `Assigned to ${staff.find((x) => x.key === d.tech)!.name}`, authorId: desk, createdAt: new Date(receivedAt.getTime() + 0.2 * H) });
    }
    if (d.stage !== "received") {
      await db.insert(s.ticketEvents).values({ ticketId: t.id, type: "stage_change", fromStage: "received", toStage: d.stage, body: `Received → ${d.stage.replace(/_/g, " ")}`, authorId: d.tech ? id[d.tech] : desk, createdAt: doneAt ?? ago(d.receivedH / 2) });
    }
    if (d.remark) {
      await db.insert(s.ticketEvents).values({ ticketId: t.id, type: "remark", visibility: "customer", body: d.remark, authorId: d.tech ? id[d.tech] : desk, createdAt: ago(Math.max(0.3, (d.viewedH ?? 1) + 0.5)) });
    }
    if (d.cust[0] === "Mr Rahul") {
      const [ev] = await db
        .insert(s.ticketEvents)
        .values({ ticketId: t.id, type: "remark", body: "Can you double-check the digitizer flex? Might be a connector issue rather than the panel.", authorId: id.arun, createdAt: ago(18) })
        .returning({ id: s.ticketEvents.id });
      await db.insert(s.ticketTags).values({ ticketId: t.id, eventId: ev.id, taggedUserId: id.vignesh, taggedById: id.arun, kind: "collaborate", createdAt: ago(18) });
      await db.insert(s.ticketEvents).values({ ticketId: t.id, type: "tag", body: "Tagged Vignesh Raj", authorId: id.arun, createdAt: ago(18) });
    }
    if (d.cust[0] === "Mr Karthick" && d.stage === "done") {
      await db.insert(s.ticketParts).values({ ticketId: t.id, name: "Earpiece speaker (iPhone 13)", quantity: 1, unitPrice: 2200 * 100, addedById: id.arun });
    }
  }

  console.log("Demo staff (password = SEED_STAFF_PASSWORD in .env):");
  for (const u of staff) console.log(`  ${u.role.padEnd(11)} ${u.email}`);
  console.log(`Created ${demos.length} demo job sheets.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
