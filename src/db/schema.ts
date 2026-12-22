import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { InvoiceConfig } from "@/lib/invoice";
import type { ChecklistEntry } from "@/lib/job-sheet";

/*
 * Modelled on Speed Mobiles' paper job sheet (e.g. "S1800002026/1767").
 * Field comments quote the printed label where there is one.
 */

/* ────────────────────────────────────────────────────────────────────────────
 * Enums
 * ──────────────────────────────────────────────────────────────────────────── */

/** Manager = branch supervisor over Front Desk and Technicians in their branch(es). */
export const userRole = pgEnum("user_role", ["admin", "front_desk", "technician", "manager"]);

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
  "work_log", //             technician action & proof entry (gates stage moves)
  "qa_requested",
  "qa_approved",
  "qa_rejected",
  "payment",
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
    /** No longer used: invoices carry the job sheet number. Kept for already-issued numbers. */
    invoicePrefix: text("invoice_prefix"),
    invoiceNextSeq: integer("invoice_next_seq").notNull().default(1),

    /**
     * Job ID format [LOCATION_ID]-[MM]-[YYYY]-[SEQUENCE], e.g. "TBM-12-2026-0007".
     * When set, new jobs use it (legacy PREFIX/SEQ otherwise). The sequence restarts
     * each jobIdReset period; counters live in job_id_counters.
     */
    locationCode: text("location_code").unique(),
    jobIdReset: text("job_id_reset", { enum: ["monthly", "yearly", "never"] }).notNull().default("monthly"),

    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    check("branches_prefix_format", sql`${t.jobSheetPrefix} ~ '^[A-Z0-9]{2,20}$'`),
    check("branches_location_code_format", sql`${t.locationCode} is null or ${t.locationCode} ~ '^[A-Z0-9]{2,10}$'`),
  ],
);

/** Atomic per-branch, per-period Job ID sequence (period "2026-12", "2026" or "all"). */
export const jobIdCounters = pgTable(
  "job_id_counters",
  {
    branchId: uuid("branch_id").notNull().references(() => branches.id, { onDelete: "cascade" }),
    period: text("period").notNull(),
    lastSeq: integer("last_seq").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.branchId, t.period] })],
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

/** Branch assignments: a user may be scoped to several branches. users.branchId stays the primary one. */
export const userBranches = pgTable(
  "user_branches",
  {
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id").notNull().references(() => branches.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.branchId] }), index("user_branches_branch_idx").on(t.branchId)],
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
 * Device catalogue — the one map shared by intake ("Add device") and inventory
 * (parts are filed under Category → Device). Typing a device at intake
 * autocompletes from here; unknown devices are created inline.
 * ──────────────────────────────────────────────────────────────────────────── */

export const deviceModels = pgTable(
  "device_models",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    brand: text("brand").notNull(), //            Apple
    deviceType: text("device_type").notNull(), // iPhone
    model: text("model").notNull(), //            13 Pro
    /**
     * Duplicate guard: brand + type + model, upper-cased with every space removed,
     * so "iphone 12 pro", " iPhone   12 Pro " and "IPHONE 12PRO" are the same device.
     * Must match deviceKey() in src/lib/devices.ts.
     */
    normKey: text("norm_key")
      .notNull()
      .generatedAlwaysAs(sql`upper(regexp_replace(brand || device_type || model, '\\s+', '', 'g'))`),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("device_models_norm_key_uq").on(t.normKey)],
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
    deviceModelId: uuid("device_model_id").references(() => deviceModels.id, { onDelete: "set null" }),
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
    /** SENSITIVE. Account signed in on the device (Apple ID / Google email), encrypted like the passcode. */
    deviceAccountEnc: text("device_account_enc"),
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
    /** How the advance was paid (null: none, or recorded before this was asked). UPI keeps its transaction number. */
    advanceMode: text("advance_mode", { enum: ["upi", "cash"] }),
    advanceReference: text("advance_reference"),
    /** The day the advance was taken (null on older jobs: counted on the intake date). */
    advanceAt: timestamp("advance_at", { withTimezone: true }),
    /** "Invoice No." — the job sheet number, set at creation (older jobs may hold a separately issued one). */
    invoiceNo: text("invoice_no").unique(),

    // ── Warranty (set at completion) ─────────────────────────────────────
    warrantyMonths: integer("warranty_months"), //   3, 6 …
    warrantyNotes: text("warranty_notes"),
    warrantyExpiresAt: timestamp("warranty_expires_at", { withTimezone: true }), // set on delivery

    // ── QA (quality check by the creator / branch desk) ──────────────────
    qaCompletedById: text("qa_completed_by_id").references(() => users.id, { onDelete: "set null" }),
    qaCompletedAt: timestamp("qa_completed_at", { withTimezone: true }),
    /** Set when the balance was collected through "Complete payment". */
    paidAt: timestamp("paid_at", { withTimezone: true }),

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
    /** The exact traced unit (product code / batch) that was fitted. */
    stockUnitId: uuid("stock_unit_id").references(() => stockUnits.id, { onDelete: "set null" }),
    /** Customer warranty on this replaced component (months); expiry is set on delivery. */
    warrantyMonths: integer("warranty_months"),
    warrantyExpiresAt: timestamp("warranty_expires_at", { withTimezone: true }),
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
  "transferred", // units moved to or from another branch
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
    /** Device this part is filed under (Category → Device). Null for generic parts. */
    deviceModelId: uuid("device_model_id").references(() => deviceModels.id, { onDelete: "set null" }),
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

/**
 * Every device model a part fits (a battery for iPhone 12 and iPhone 12 Pro).
 * inventory_items.device_model_id is the main one and a trigger keeps it in this list.
 */
export const inventoryItemDevices = pgTable(
  "inventory_item_devices",
  {
    itemId: uuid("item_id").notNull().references(() => inventoryItems.id, { onDelete: "cascade" }),
    deviceModelId: uuid("device_model_id").notNull().references(() => deviceModels.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.deviceModelId] }), index("inventory_item_devices_device_idx").on(t.deviceModelId)],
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
 * Individually traced stock: every unit received carries a unique product code and
 * its batch, supplier, purchase date and supplier warranty. When fitted it links to
 * the job, so searching a product code shows its whole life.
 */
export const stockUnitStatus = pgEnum("stock_unit_status", ["in_stock", "used", "written_off"]);

export const stockUnits = pgTable(
  "stock_units",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id").notNull().references(() => inventoryItems.id),
    productCode: text("product_code").notNull().unique(),
    batchNo: text("batch_no").notNull(),
    supplier: text("supplier"),
    purchaseDate: timestamp("purchase_date", { withTimezone: true }),
    /** Supplier warranty on the part, months. */
    warrantyMonths: integer("warranty_months"),
    costPrice: integer("cost_price"), // paise
    status: stockUnitStatus("status").notNull().default("in_stock"),
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "set null" }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("stock_units_item_status_idx").on(t.itemId, t.status, t.createdAt),
    index("stock_units_batch_idx").on(t.batchNo),
    index("stock_units_ticket_idx").on(t.ticketId),
  ],
);

export const INVENTORY_AUDIT_ACTIONS = [
  "item_created",
  "item_updated",
  "item_activated",
  "item_deactivated",
  "stock_in",
  "adjustment",
  "deducted",
  "returned",
  "import",
  "transferred",
  "device_created",
  "device_updated",
  "device_merged",
  "device_deleted",
] as const;

/** Immutable inventory audit trail (a DB trigger rejects UPDATE/DELETE). */
export const inventoryAuditLogs = pgTable(
  "inventory_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    action: text("action", { enum: INVENTORY_AUDIT_ACTIONS }).notNull(),
    itemId: uuid("item_id").references(() => inventoryItems.id, { onDelete: "set null" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "set null" }),
    summary: text("summary").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>(),
    authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("inventory_audit_item_idx").on(t.itemId, t.createdAt), index("inventory_audit_branch_idx").on(t.branchId, t.createdAt)],
);

/**
 * Technician "Action & Proof" log. Every stage move by a technician needs one;
 * a part replacement logged here deducts the part from stock in the same transaction.
 */
export const ticketWorkLogs = pgTable(
  "ticket_work_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    action: text("action").notNull(), //  "Replaced battery"
    proof: text("proof").notNull(), //    what was tested / observed
    fromStage: ticketStage("from_stage"),
    toStage: ticketStage("to_stage"),
    ticketPartId: uuid("ticket_part_id").references(() => ticketParts.id, { onDelete: "set null" }),
    authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_work_logs_ticket_idx").on(t.ticketId, t.createdAt)],
);

/** QA desk decisions (approve → Done, reject → back to the technician). */
export const qaReviews = pgTable(
  "qa_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    result: text("result", { enum: ["approved", "rejected"] }).notNull(),
    checklist: jsonb("checklist").$type<ChecklistEntry[]>().notNull().default([]),
    reason: text("reason"),
    reviewerId: text("reviewer_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("qa_reviews_ticket_idx").on(t.ticketId, t.createdAt)],
);

/** In-app notifications (QA requested / returned / approved, assignments). */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["qa_requested", "qa_rejected", "qa_approved", "assigned"] }).notNull(),
    title: text("title").notNull(),
    body: text("body"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_inbox_idx").on(t.userId, t.readAt, t.createdAt)],
);

/** Collected payments. UPI needs a transaction reference; cash keeps the denomination count. */
export type CashCount = { note: number; count: number }[];
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id").notNull().references(() => tickets.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(), //          paise applied to the bill
    mode: text("mode", { enum: ["upi", "cash"] }).notNull(),
    reference: text("reference"), //                 UPI transaction / reference ID
    denominations: jsonb("denominations").$type<CashCount>(),
    coins: integer("coins"), //                      paise
    tendered: integer("tendered"), //                cash handed over (paise)
    changeGiven: integer("change_given"), //         paise
    receivedById: text("received_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payments_ticket_idx").on(t.ticketId), index("payments_created_idx").on(t.createdAt)],
);

/** Printed invoice layout (one row for the whole shop). Shape and defaults: src/lib/invoice.ts. */
export const invoiceSettings = pgTable(
  "invoice_settings",
  {
    id: integer("id").primaryKey().default(1),
    config: jsonb("config").$type<InvoiceConfig>().notNull(),
    updatedById: text("updated_by_id").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("invoice_settings_one_row", sql`${t.id} = 1`)],
);

/** Barcode label templates for the TSC TTP-450 (or any label printer). branchId null = all branches. */
export const labelTemplates = pgTable(
  "label_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    widthMm: doublePrecision("width_mm").notNull(),
    heightMm: doublePrecision("height_mm").notNull(),
    gapMm: doublePrecision("gap_mm").notNull().default(2),
    dpi: integer("dpi").notNull().default(203),
    /** Ordered content keys, e.g. ["jobId","barcode","clientName"]. */
    fields: jsonb("fields").$type<string[]>().notNull().default([]),
    /** auto = spill onto extra labels when it doesn't fit; fixed = always `copies` labels. */
    multiLabel: text("multi_label", { enum: ["auto", "fixed"] }).notNull().default("auto"),
    copies: integer("copies").notNull().default(1),
    /** Labels per physical sheet: side by side (across) and stacked (down). widthMm/heightMm are one label. */
    labelsAcross: integer("labels_across").notNull().default(1),
    labelsDown: integer("labels_down").notNull().default(1),
    colGapMm: doublePrecision("col_gap_mm").notNull().default(2),
    rowGapMm: doublePrecision("row_gap_mm").notNull().default(2),
    /** Clockwise print angle: 0, 90, 180 or 270. */
    rotation: integer("rotation").notNull().default(0),
    /** Printer alignment: moves the print right (+) / left (-) and down (+) / up (-). */
    offsetXMm: doublePrecision("offset_x_mm").notNull().default(0),
    offsetYMm: doublePrecision("offset_y_mm").notNull().default(0),
    isDefault: boolean("is_default").notNull().default(false),
    createdById: text("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  },
  (t) => [
    check("label_templates_size", sql`${t.widthMm} between 10 and 120 and ${t.heightMm} between 10 and 300`),
    check("label_templates_copies", sql`${t.copies} between 1 and 6`),
    check("label_templates_grid", sql`${t.labelsAcross} between 1 and 4 and ${t.labelsDown} between 1 and 6`),
    check("label_templates_rotation", sql`${t.rotation} in (0, 90, 180, 270)`),
    check("label_templates_offset", sql`${t.offsetXMm} between -10 and 10 and ${t.offsetYMm} between -10 and 10`),
  ],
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
  branchLinks: many(userBranches),
  assignedTickets: many(tickets, { relationName: "assignee" }),
  tags: many(ticketTags, { relationName: "tagged" }),
}));

export const userBranchesRelations = relations(userBranches, ({ one }) => ({
  user: one(users, { fields: [userBranches.userId], references: [users.id] }),
  branch: one(branches, { fields: [userBranches.branchId], references: [branches.id] }),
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
  createdBy: one(users, { fields: [tickets.createdById], references: [users.id], relationName: "creator" }),
  qaCompletedBy: one(users, { fields: [tickets.qaCompletedById], references: [users.id], relationName: "qa" }),
  deviceModel: one(deviceModels, { fields: [tickets.deviceModelId], references: [deviceModels.id] }),
  parts: many(ticketParts),
  workLogs: many(ticketWorkLogs),
  qaReviews: many(qaReviews),
  payments: many(payments),
  events: many(ticketEvents),
  tags: many(ticketTags),
  lookups: many(ticketLookups),
}));

export const ticketPartsRelations = relations(ticketParts, ({ one }) => ({
  ticket: one(tickets, { fields: [ticketParts.ticketId], references: [tickets.id] }),
  inventoryItem: one(inventoryItems, { fields: [ticketParts.inventoryItemId], references: [inventoryItems.id] }),
  stockUnit: one(stockUnits, { fields: [ticketParts.stockUnitId], references: [stockUnits.id] }),
}));

export const inventoryItemsRelations = relations(inventoryItems, ({ one, many }) => ({
  branch: one(branches, { fields: [inventoryItems.branchId], references: [branches.id] }),
  deviceModel: one(deviceModels, { fields: [inventoryItems.deviceModelId], references: [deviceModels.id] }),
  fits: many(inventoryItemDevices),
  movements: many(inventoryMovements),
  units: many(stockUnits),
}));

export const stockUnitsRelations = relations(stockUnits, ({ one }) => ({
  item: one(inventoryItems, { fields: [stockUnits.itemId], references: [inventoryItems.id] }),
  ticket: one(tickets, { fields: [stockUnits.ticketId], references: [tickets.id] }),
  createdBy: one(users, { fields: [stockUnits.createdById], references: [users.id] }),
}));

export const ticketWorkLogsRelations = relations(ticketWorkLogs, ({ one }) => ({
  ticket: one(tickets, { fields: [ticketWorkLogs.ticketId], references: [tickets.id] }),
  author: one(users, { fields: [ticketWorkLogs.authorId], references: [users.id] }),
  part: one(ticketParts, { fields: [ticketWorkLogs.ticketPartId], references: [ticketParts.id] }),
}));

export const qaReviewsRelations = relations(qaReviews, ({ one }) => ({
  ticket: one(tickets, { fields: [qaReviews.ticketId], references: [tickets.id] }),
  reviewer: one(users, { fields: [qaReviews.reviewerId], references: [users.id] }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  ticket: one(tickets, { fields: [payments.ticketId], references: [tickets.id] }),
  receivedBy: one(users, { fields: [payments.receivedById], references: [users.id] }),
}));

export const inventoryItemDevicesRelations = relations(inventoryItemDevices, ({ one }) => ({
  item: one(inventoryItems, { fields: [inventoryItemDevices.itemId], references: [inventoryItems.id] }),
  deviceModel: one(deviceModels, { fields: [inventoryItemDevices.deviceModelId], references: [deviceModels.id] }),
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
