import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ChecklistEntry } from "@/lib/job-sheet";

/*
 * Modelled on Speed Mobiles' paper job sheet (e.g. "S1800002026/1767").
 * Field comments quote the printed label where there is one.
 */

/* ────────────────────────────────────────────────────────────────────────────
 * Enums
 * ──────────────────────────────────────────────────────────────────────────── */

export const userRole = pgEnum("user_role", ["admin", "front_desk", "technician"]);

/** "Service Type" — paper default is "Carry in". */
export const serviceType = pgEnum("service_type", ["carry_in", "pickup", "courier", "onsite"]);

/**
 * Internal workflow stage (technicians / front desk).
 * Customers never see this directly: it maps to a simpler public status
 * ("Received", "In Process", "Done", "Delivered"…) via PUBLIC_STATUS in
 * src/lib/job-sheet.ts. One source of truth, so the two can never disagree.
 */
export const ticketStage = pgEnum("ticket_stage", [
  "received", //           → Received
  "diagnosing", //         → In Process
  "awaiting_approval", //  → Awaiting your approval
  "awaiting_parts", //     → In Process
  "in_repair", //          → In Process
  "quality_check", //      → In Process
  "done", //               → Done — ready for pickup   (paper: "Done")
  "delivered", //          → Delivered                 (closed)
  "returned", //           → Returned without repair   (closed)
  "cancelled", //          → Cancelled                 (closed)
]);

export const ticketEventType = pgEnum("ticket_event_type", [
  "created",
  "stage_change",
  "remark", //               "Comment by technician" + internal side notes
  "assignment",
  "tag",
  "estimate_change",
  "credential_viewed", //    audit: someone revealed the device password / pattern
]);

export const eventVisibility = pgEnum("event_visibility", ["internal", "customer"]);

/* ────────────────────────────────────────────────────────────────────────────
 * Branches — each prints its own job sheet header
 * ──────────────────────────────────────────────────────────────────────────── */

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Internal name / "Location" on the job sheet: "Tambaram". */
    name: text("name").notNull(),
    /** Header title on the printed sheet, e.g. "iPhone & iPad Repairs". Falls back to "Speed Mobiles". */
    displayName: text("display_name"),
    addressLine: text("address_line"), // "Opp KVB bank west Tambaram"
    city: text("city"),
    state: text("state"),
    pincode: text("pincode"),
    phone: text("phone"), //              "Mobile"
    altPhone: text("alt_phone"), //       "Alternate number"
    website: text("website").default("speedmobileservice.in"),
    mapUrl: text("map_url"),
    /** Printed "Terms & Conditions" block. Editable by Admin. */
    termsText: text("terms_text"),

    /**
     * Job sheet numbering: `${prefix}/${seq}` → "S1800002026/1767".
     * Admin can change the prefix (e.g. at year change) and the next number
     * (to continue on from the paper book). Allocated atomically with
     * UPDATE … SET job_sheet_next_seq = job_sheet_next_seq + 1 RETURNING.
     */
    jobSheetPrefix: text("job_sheet_prefix").notNull().unique(),
    jobSheetNextSeq: integer("job_sheet_next_seq").notNull().default(1),
    /** Same idea for "Invoice No.", issued at billing. */
    invoicePrefix: text("invoice_prefix"),
    invoiceNextSeq: integer("invoice_next_seq").notNull().default(1),

    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [check("branches_prefix_format", sql`${t.jobSheetPrefix} ~ '^[A-Z0-9]{2,20}$'`)],
);

/* ────────────────────────────────────────────────────────────────────────────
 * Auth — Better Auth tables + admin plugin fields + staff fields
 * ──────────────────────────────────────────────────────────────────────────── */

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    role: userRole("role").notNull().default("technician"),
    banned: boolean("banned").default(false), // = deactivated
    banReason: text("ban_reason"),
    banExpires: timestamp("ban_expires", { withTimezone: true }),
    phone: text("phone"),
    /** Home branch. Null for Admin. */
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [index("users_role_branch_idx").on(t.role, t.branchId)],
);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  impersonatedBy: text("impersonated_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

/* ────────────────────────────────────────────────────────────────────────────
 * Customers — paper captures only "Name" and "Mobile number"
 * ──────────────────────────────────────────────────────────────────────────── */

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(), //       "Mr Karthick" — salutation kept as typed
    /** Normalized 10-digit Indian mobile, e.g. "9940166443". Counter lookup key. */
    mobile: text("mobile").notNull(),
    altMobile: text("alt_mobile"),
    notes: text("notes"), //               internal only
    firstBranchId: uuid("first_branch_id").references(() => branches.id, { onDelete: "set null" }),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
    deletedAt: timestamp("deleted_at", { withTimezone: true }), // soft delete
  },
  (t) => [
    uniqueIndex("customers_mobile_uq").on(t.mobile).where(sql`${t.deletedAt} is null`),
    index("customers_name_idx").on(t.name),
  ],
);

/* ────────────────────────────────────────────────────────────────────────────
 * Tickets = job sheets
 * Device fields live on the ticket (as on paper), so each sheet is a faithful
 * snapshot; a customer's device history is just their past tickets.
 * ──────────────────────────────────────────────────────────────────────────── */

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // ── Identity ──────────────────────────────────────────────────────────
    /** "Job Sheet No." exactly as printed: "S1800002026/1767". */
    jobSheetNo: text("job_sheet_no").notNull().unique(),
    jobSheetSeq: integer("job_sheet_seq").notNull(),
    branchId: uuid("branch_id").notNull().references(() => branches.id), // "Location"
    /**
     * Random 8-char key embedded in the printed QR
     * (/s/S1800002026-1767?k=7K3QX9AB) so scanning opens the status directly.
     * Typing the number by hand instead requires the last 4 digits of the mobile.
     * Stops anyone from walking the sequential numbers to read other jobs.
     */
    statusKey: text("status_key").notNull(),
    /** Date + time on the sheet: "17-11-2026 11:23". */
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    serviceType: serviceType("service_type").notNull().default("carry_in"),

    // ── Customer ──────────────────────────────────────────────────────────
    customerId: uuid("customer_id").notNull().references(() => customers.id),

    // ── Device ────────────────────────────────────────────────────────────
    brand: text("brand").notNull(), //                       "Apple"
    deviceType: text("device_type").notNull(), //            "Device": "iPhone"
    model: text("model").notNull(), //                       "Device Model": "13", "SE2020"
    /** "Serial Number" — null when the sheet says "Nill". */
    serialNumber: text("serial_number"),
    /** "Product Configuration" — storage/colour, optional. */
    productConfiguration: text("product_configuration"),
    /** "Condition Of The Product" — e.g. "On Condition", scratches, dents. */
    condition: text("condition"),

    /**
     * SENSITIVE. "Password" (device passcode) and "Security Pattern code".
     * AES-256-GCM encrypted at the application layer (src/lib/secrets.ts); key in
     * env DEVICE_SECRET_KEY. Masked in UI, reveal is audited (credential_viewed
     * event), never shown on the public page, auto-purged N days after delivery.
     * Pattern stored as the 3×3 grid sequence, e.g. "1-4-7-8-9".
     */
    devicePasswordEnc: text("device_password_enc"),
    securityPatternEnc: text("security_pattern_enc"),
    credentialsPurgedAt: timestamp("credentials_purged_at", { withTimezone: true }),

    // ── Intake ────────────────────────────────────────────────────────────
    /** "Problem Reported By The Customer" — the main complaint. */
    problemReported: text("problem_reported").notNull(),
    /**
     * Pre-repair functional checklist (Touch, Face ID, Main Camera, Front Camera,
     * Speaker, Mic, Charging, Receiver). Labels snapshotted per ticket so editing
     * the master list later never rewrites history.
     */
    preRepairChecklist: jsonb("pre_repair_checklist").$type<ChecklistEntry[]>().notNull().default([]),
    /** Digital stand-in for "Customer signature". */
    termsAcknowledgedAt: timestamp("terms_acknowledged_at", { withTimezone: true }),
    /** Optional on-screen signature (SVG path data), if we enable a signature pad. */
    customerSignatureSvg: text("customer_signature_svg"),
    /** Tear-off stub: "expected delivery date". */
    expectedDeliveryAt: timestamp("expected_delivery_at", { withTimezone: true }),

    // ── Work ──────────────────────────────────────────────────────────────
    stage: ticketStage("stage").notNull().default("received"),
    /** "Technician" — blank at intake, filled in later. */
    assignedTechnicianId: text("assigned_technician_id").references(() => users.id, { onDelete: "set null" }),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),

    // ── Money (paise) ─────────────────────────────────────────────────────
    estimatedCost: integer("estimated_cost"), //   "Estimated Cost" ₹3,800.00 → 380000
    finalAmount: integer("final_amount"),
    advancePaid: integer("advance_paid").notNull().default(0),
    /** "Invoice No." — issued at billing from branch.invoicePrefix/NextSeq. */
    invoiceNo: text("invoice_no").unique(),

    // ── Warranty (set at completion) ─────────────────────────────────────
    warrantyMonths: integer("warranty_months"), //   3, 6 …
    warrantyNotes: text("warranty_notes"),
    warrantyExpiresAt: timestamp("warranty_expires_at", { withTimezone: true }), // set on delivery

    // ── Lifecycle timestamps ─────────────────────────────────────────────
    doneAt: timestamp("done_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    lastCustomerViewAt: timestamp("last_customer_view_at", { withTimezone: true }),
    customerViewCount: integer("customer_view_count").notNull().default(0),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    // job_sheet_no is globally unique; (branch, seq) is not, since a new prefix (e.g. new year) may restart numbering.
    index("tickets_branch_seq_idx").on(t.branchId, t.jobSheetSeq),
    index("tickets_branch_stage_idx").on(t.branchId, t.stage),
    index("tickets_tech_stage_idx").on(t.assignedTechnicianId, t.stage),
    index("tickets_customer_idx").on(t.customerId),
    index("tickets_done_idx").on(t.doneAt),
    index("tickets_last_view_idx").on(t.lastCustomerViewAt),
  ],
);

/** "Parts used" — structured so the printed sheet / invoice can list them. */
export const ticketParts = pgTable(
  "ticket_parts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    name: text("name").notNull(), //       "Earpiece speaker", "Battery (OEM)"
    quantity: integer("quantity").notNull().default(1),
    unitPrice: integer("unit_price"), //   paise, optional
    /** Cost price at the moment it was fitted (paise) — keeps historical margins stable. */
    unitCost: integer("unit_cost"),
    /** Set when the part was taken from stock — removing the part returns it to stock. */
    inventoryItemId: uuid("inventory_item_id").references(() => inventoryItems.id, { onDelete: "set null" }),
    addedById: text("added_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_parts_ticket_idx").on(t.ticketId)],
);

/* ────────────────────────────────────────────────────────────────────────────
 * Inventory — components (screens, batteries…) and devices (e.g. refurbished
 * phones for sale), stocked per branch, with a full movement audit trail.
 * ──────────────────────────────────────────────────────────────────────────── */

export const inventoryKind = pgEnum("inventory_kind", ["component", "device"]);
export const inventoryMovementReason = pgEnum("inventory_movement_reason", [
  "stock_in", //   received from supplier
  "used", //       fitted on a job sheet
  "returned", //   part removed from a job sheet → back on the shelf
  "adjustment", // stock count correction, damage, loss
]);

export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id").notNull().references(() => branches.id),
    kind: inventoryKind("kind").notNull().default("component"),
    name: text("name").notNull(), //                 "iPhone 13 display (OLED)"
    category: text("category").notNull().default("Other"), // Screen, Battery, Camera…
    brand: text("brand"), //                          Apple
    /** Free text the picker matches against the job's device: "iPhone 13, iPhone 13 Pro". */
    compatibleWith: text("compatible_with"),
    grade: text("grade"), //                          Original / OEM / High copy
    sku: text("sku"),
    location: text("location"), //                    shelf / bin, "Drawer A3"
    costPrice: integer("cost_price"), //             paise
    sellPrice: integer("sell_price"), //             paise — default unit price on a job sheet
    quantity: integer("quantity").notNull().default(0),
    reorderLevel: integer("reorder_level").notNull().default(0),
    notes: text("notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    check("inventory_quantity_nonnegative", sql`${t.quantity} >= 0`),
    uniqueIndex("inventory_branch_sku_uq").on(t.branchId, t.sku).where(sql`${t.sku} is not null`),
    index("inventory_branch_kind_idx").on(t.branchId, t.kind, t.isActive),
  ],
);

export const inventoryMovements = pgTable(
  "inventory_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id").notNull().references(() => inventoryItems.id, { onDelete: "cascade" }),
    change: integer("change").notNull(), //          +5 received, −1 used
    quantityAfter: integer("quantity_after").notNull(),
    reason: inventoryMovementReason("reason").notNull(),
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "set null" }),
    note: text("note"),
    authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("inventory_movements_item_idx").on(t.itemId, t.createdAt)],
);

/**
 * Ticket timeline: stage changes, remarks, assignments, tags, estimate changes,
 * credential reveals. The latest customer-visible technician remark is what
 * prints as "Comment by technician" and shows on the status page.
 */
export const ticketEvents = pgTable(
  "ticket_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    type: ticketEventType("type").notNull(),
    visibility: eventVisibility("visibility").notNull().default("internal"),
    fromStage: ticketStage("from_stage"),
    toStage: ticketStage("to_stage"),
    body: text("body"),
    authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_events_ticket_idx").on(t.ticketId, t.createdAt)],
);

/** Technician tags (collaborate / handoff). Drives each tech's "Tagged" inbox. */
export const ticketTags = pgTable(
  "ticket_tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").references(() => ticketEvents.id, { onDelete: "set null" }),
    taggedUserId: text("tagged_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    taggedById: text("tagged_by_id").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind", { enum: ["collaborate", "handoff"] }).notNull().default("collaborate"),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ticket_tags_inbox_idx").on(t.taggedUserId, t.acknowledgedAt),
    index("ticket_tags_ticket_idx").on(t.ticketId),
  ],
);

/** Every public status check → "recently checked by customer" panel. IP hashed. */
export const ticketLookups = pgTable(
  "ticket_lookups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    via: text("via", { enum: ["qr", "manual"] }).notNull(),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_lookups_ticket_idx").on(t.ticketId, t.createdAt)],
);

/* ────────────────────────────────────────────────────────────────────────────
 * Relations
 * ──────────────────────────────────────────────────────────────────────────── */

export const branchesRelations = relations(branches, ({ many }) => ({
  staff: many(users),
  tickets: many(tickets),
}));

export const usersRelations = relations(users, ({ one, many }) => ({
  branch: one(branches, { fields: [users.branchId], references: [branches.id] }),
  assignedTickets: many(tickets, { relationName: "assignee" }),
  tags: many(ticketTags, { relationName: "tagged" }),
}));

export const customersRelations = relations(customers, ({ one, many }) => ({
  firstBranch: one(branches, { fields: [customers.firstBranchId], references: [branches.id] }),
  tickets: many(tickets),
}));

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  branch: one(branches, { fields: [tickets.branchId], references: [branches.id] }),
  customer: one(customers, { fields: [tickets.customerId], references: [customers.id] }),
  assignedTechnician: one(users, {
    fields: [tickets.assignedTechnicianId],
    references: [users.id],
    relationName: "assignee",
  }),
  createdBy: one(users, { fields: [tickets.createdById], references: [users.id] }),
  parts: many(ticketParts),
  events: many(ticketEvents),
  tags: many(ticketTags),
  lookups: many(ticketLookups),
}));

export const ticketPartsRelations = relations(ticketParts, ({ one }) => ({
  ticket: one(tickets, { fields: [ticketParts.ticketId], references: [tickets.id] }),
  inventoryItem: one(inventoryItems, { fields: [ticketParts.inventoryItemId], references: [inventoryItems.id] }),
}));

export const inventoryItemsRelations = relations(inventoryItems, ({ one, many }) => ({
  branch: one(branches, { fields: [inventoryItems.branchId], references: [branches.id] }),
  movements: many(inventoryMovements),
}));

export const inventoryMovementsRelations = relations(inventoryMovements, ({ one }) => ({
  item: one(inventoryItems, { fields: [inventoryMovements.itemId], references: [inventoryItems.id] }),
  ticket: one(tickets, { fields: [inventoryMovements.ticketId], references: [tickets.id] }),
  author: one(users, { fields: [inventoryMovements.authorId], references: [users.id] }),
}));

export const ticketEventsRelations = relations(ticketEvents, ({ one }) => ({
  ticket: one(tickets, { fields: [ticketEvents.ticketId], references: [tickets.id] }),
  author: one(users, { fields: [ticketEvents.authorId], references: [users.id] }),
}));

export const ticketTagsRelations = relations(ticketTags, ({ one }) => ({
  ticket: one(tickets, { fields: [ticketTags.ticketId], references: [tickets.id] }),
  event: one(ticketEvents, { fields: [ticketTags.eventId], references: [ticketEvents.id] }),
  taggedUser: one(users, { fields: [ticketTags.taggedUserId], references: [users.id], relationName: "tagged" }),
  taggedBy: one(users, { fields: [ticketTags.taggedById], references: [users.id] }),
}));

export const ticketLookupsRelations = relations(ticketLookups, ({ one }) => ({
  ticket: one(tickets, { fields: [ticketLookups.ticketId], references: [tickets.id] }),
}));
