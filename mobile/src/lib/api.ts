import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type { CheckResult, Stage } from "./domain";

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "https://speedmobiles.vercel.app").replace(/\/+$/, "");

/* ── token storage: Keychain / Keystore on device, localStorage only for the web preview ── */
const KEY = "speedmobiles.session";
export const tokenStore = {
  async get() {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(KEY) ?? null;
    return SecureStore.getItemAsync(KEY);
  },
  async set(v: string) {
    if (Platform.OS === "web") return void globalThis.localStorage?.setItem(KEY, v);
    await SecureStore.setItemAsync(KEY, v, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async clear() {
    if (Platform.OS === "web") return void globalThis.localStorage?.removeItem(KEY);
    await SecureStore.deleteItemAsync(KEY);
  },
};

export class ApiError extends Error {
  constructor(public status: number, message: string, public errors?: Record<string, string[] | undefined>) {
    super(message);
  }
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;
export const setToken = (t: string | null) => (token = t);
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/m/${path.replace(/^\/+/, "")}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "No connection. Check your internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { message?: string; errors?: Record<string, string[]> };
  if (res.status === 401 && path !== "session") onUnauthorized?.();
  if (!res.ok) throw new ApiError(res.status, data?.message ?? `Request failed (${res.status})`, data?.errors);
  return data as T;
}

/* ── shapes returned by /api/m (only fields the app uses) ── */

export type Role = "admin" | "manager" | "front_desk" | "technician";
export type Me = {
  id: string;
  name: string;
  role: Role;
  branch: { id: string; name: string } | null;
  /** Every branch this person works at (all of them for admins). */
  branches?: { id: string; name: string }[];
  notifications?: number;
};

export const ROLE_LABEL: Record<Role, string> = { admin: "Admin", manager: "Manager", front_desk: "Front desk", technician: "Specialist" };
export const isDeskRole = (r?: Role) => r === "front_desk" || r === "manager" || r === "admin";
export const isSupervisor = (r?: Role) => r === "manager" || r === "admin";

export type TicketRow = {
  id: string;
  jobSheetNo: string;
  stage: Stage;
  brand: string;
  deviceType: string;
  model: string;
  problemReported: string;
  receivedAt: string;
  expectedDeliveryAt: string | null;
  estimatedCost: number | null;
  doneAt: string | null;
  deliveredAt: string | null;
  lastCustomerViewAt: string | null;
  customerViewCount: number;
  assignedTechnicianId: string | null;
  customerName: string;
  customerMobile: string;
  branchName: string;
  techName: string | null;
};

export type Caps = {
  view: boolean;
  editIntake: boolean;
  stages: Stage[];
  /** Technician moves need an Action & Proof work log. */
  proofRequired: boolean;
  /** Waiting at the QA desk: locked for the technician. */
  qaLocked: boolean;
  qa: boolean;
  payment: boolean;
  assign: boolean;
  billing: boolean;
  parts: boolean;
  remark: boolean;
  tag: boolean;
  revealCredentials: boolean;
  print: boolean;
};

export type TicketDetail = {
  id: string;
  jobSheetNo: string;
  stage: Stage;
  serviceType: string;
  brand: string;
  deviceType: string;
  model: string;
  serialNumber: string | null;
  productConfiguration: string | null;
  condition: string | null;
  problemReported: string;
  preRepairChecklist: { key: string; label: string; result: CheckResult }[];
  receivedAt: string;
  expectedDeliveryAt: string | null;
  deviceModelId: string | null;
  estimatedCost: number | null;
  finalAmount: number | null;
  qaCompletedAt: string | null;
  qaCompletedBy: { id: string; name: string } | null;
  createdBy: { id: string; name: string; role: Role } | null;
  advancePaid: number;
  advanceMode: "upi" | "cash" | null;
  advanceReference: string | null;
  invoiceNo: string | null;
  warrantyMonths: number | null;
  warrantyNotes: string | null;
  warrantyExpiresAt: string | null;
  assignedTechnicianId: string | null;
  closedAt: string | null;
  customerViewCount: number;
  lastCustomerViewAt: string | null;
  customer: { id: string; name: string; mobile: string; altMobile: string | null };
  branch: { id: string; name: string };
  assignedTechnician: { id: string; name: string } | null;
  parts: {
    id: string;
    name: string;
    quantity: number;
    unitPrice: number | null;
    inventoryItemId: string | null;
    warrantyMonths: number | null;
    warrantyExpiresAt: string | null;
    stockUnit: { productCode: string; batchNo: string | null; supplier: string | null; warrantyMonths: number | null } | null;
  }[];
  events: { id: string; type: string; visibility: "internal" | "customer"; body: string | null; createdAt: string; author: { name: string; role?: Role } | null }[];
  workLogs: { id: string; action: string; proof: string; fromStage: Stage | null; toStage: Stage | null; createdAt: string; author: { id: string; name: string } | null }[];
  qaReviews: { id: string; result: "approved" | "rejected"; reason: string | null; checklist: { key: string; label?: string; result: string; note?: string }[]; createdAt: string; reviewer: { id: string; name: string } | null }[];
  payments: { id: string; amount: number; mode: "upi" | "cash"; reference: string | null; tendered: number | null; changeGiven: number | null; createdAt: string; receivedBy: { id: string; name: string } | null }[];
  tags: { id: string; kind: string; acknowledgedAt: string | null; taggedUser: { id: string; name: string } }[];
  credentials: { hasPassword: boolean; hasPattern: boolean; purged: boolean; lastViewed: { at: string; by: string | null } | null };
  statusUrl: string | null;
  caps: Caps;
};

export type Tech = { id: string; name: string; branchId: string | null; branchName: string | null; branchIds?: string[] };

export type DeviceModel = { id: string; brand: string; deviceType: string; model: string; label: string; parts?: number };

export type Notice = { id: string; ticketId: string | null; kind: string; title: string; body: string | null; readAt: string | null; createdAt: string; jobSheetNo?: string | null };

export type Ok = { ok: true; message?: string };

export type StockPick = {
  id: string;
  name: string;
  category: string;
  grade: string | null;
  location: string | null;
  compatibleWith: string | null;
  sellPrice: number | null;
  quantity: number;
  fit: number;
};

export type InventoryRow = {
  id: string;
  kind: "component" | "device";
  name: string;
  category: string;
  brand: string | null;
  compatibleWith: string | null;
  grade: string | null;
  sku: string | null;
  location: string | null;
  costPrice: number | null;
  sellPrice: number | null;
  quantity: number;
  reorderLevel: number;
  isActive: boolean;
  branchId: string;
  branchName: string;
  deviceModelId: string | null;
  deviceLabel: string | null;
  batches: number;
};

export type InventoryGroup = {
  category: string;
  units: number;
  low: number;
  count: number;
  groups: { label: string; deviceModelId: string | null; items: InventoryRow[] }[];
};

export type StockUnit = {
  id: string;
  productCode: string;
  batchNo: string | null;
  supplier: string | null;
  purchaseDate: string | null;
  warrantyMonths: number | null;
  costPrice: number | null;
  status: "in_stock" | "used" | "written_off";
  usedAt: string | null;
  ticketId: string | null;
  jobSheetNo: string | null;
  createdAt: string;
};

export type InventoryDetail = Omit<InventoryRow, "branchName" | "deviceLabel" | "batches"> & {
  notes: string | null;
  branch: { id: string; name: string };
  deviceModel: { id: string; brand: string; deviceType: string; model: string } | null;
  movements: { id: string; change: number; quantityAfter: number; reason: "stock_in" | "used" | "returned" | "adjustment" | "transferred"; note: string | null; createdAt: string; author: string | null; ticketId: string | null; jobSheetNo: string | null }[];
  units: StockUnit[];
  audit: { id: string; action: string; summary: string; createdAt: string; author: string | null }[];
  /** Other active branches units can be moved to. */
  moveTo?: { id: string; name: string }[];
  /** Managers and admins edit price, alert level and shelf. */
  canEditDetails?: boolean;
  /** Administrators write off and hide items. */
  canEdit?: boolean;
  untracked: number;
};

export type TraceRow = {
  id: string;
  productCode: string;
  batchNo: string | null;
  supplier: string | null;
  purchaseDate: string | null;
  warrantyMonths: number | null;
  status: StockUnit["status"];
  usedAt: string | null;
  receivedAt: string;
  receivedBy: string | null;
  itemId: string;
  itemName: string;
  category: string;
  branchName: string;
  ticketId: string | null;
  jobSheetNo: string | null;
  customerName: string | null;
  customerMobile: string | null;
  partWarrantyExpiresAt: string | null;
  supplierWarrantyUntil: string | null;
  fittedBy: string | null;
};

/* ── supervision, QA, warranty, analytics ── */

export type QaRow = {
  id: string;
  jobSheetNo: string;
  brand: string;
  deviceType: string;
  model: string;
  problemReported: string;
  expectedDeliveryAt: string | null;
  branchName: string;
  customerName: string;
  createdById: string | null;
  creatorName: string | null;
  techName: string | null;
  sentAt: string | null;
  qaReturns: number;
  /** Booked in by the signed-in person (sent by newer servers only). */
  mine?: boolean;
};

export type TeamOverview = {
  techs: { id: string; name: string; banned: boolean | null; branchName: string | null; open: number; inQa: number; overdue: number; doneWeek: number; returnedFromQa: number }[];
  desk: { id: string; name: string; role: Role; banned: boolean | null; branchName: string | null; createdToday: number; createdWeek: number; qaPending: number; readyForPickup: number }[];
};

export type EscalationRow = {
  id: string;
  jobSheetNo: string;
  stage: Stage;
  brand: string;
  model: string;
  receivedAt: string;
  expectedDeliveryAt: string | null;
  updatedAt: string;
  branchName: string;
  customerName: string;
  techName: string | null;
  qaReturns: number;
};
export type Escalations = { overdue: EscalationRow[]; unassigned: EscalationRow[]; qaReturned: EscalationRow[]; stuck: EscalationRow[] };

export type ActionLogRow = { id: string; at: string; type: string; body: string | null; authorId: string | null; authorName: string | null; authorRole: Role | null; ticketId: string | null; jobSheetNo: string | null; itemId: string | null; branchName: string | null; source: "job" | "stock" };

export type WarrantyStatus = "active" | "expired" | "pending" | "none";
export type WarrantyResult = {
  id: string;
  jobSheetNo: string;
  stage: Stage;
  brand: string;
  deviceType: string;
  model: string;
  serialNumber: string | null;
  problemReported: string;
  receivedAt: string;
  deliveredAt: string | null;
  invoiceNo: string | null;
  warrantyMonths: number | null;
  warrantyExpiresAt: string | null;
  customerName: string;
  customerMobile: string;
  branchName: string;
  status: WarrantyStatus;
  parts: {
    id: string;
    name: string;
    quantity: number;
    warrantyMonths: number | null;
    warrantyExpiresAt: string | null;
    productCode: string | null;
    batchNo: string | null;
    supplier: string | null;
    category: string | null;
    status: WarrantyStatus;
  }[];
};

export type Analytics = {
  period: { key: string; label: string; from: string; to: string };
  totals: { revenue: number; delivered: number; received: number; open: number; toCollect: number; toCollectJobs: number };
  byBranch: { id: string; name: string; revenue: number; jobs: number }[];
  volumes: { day: string; received: number; delivered: number; revenue: number }[];
  pipeline: { stage: Stage; n: number }[];
  ageing: { key: string; label: string; repairing: number; ready: number; due: number }[];
  pendingByBranch: { id: string; name: string; repairing: number; ready: number; overdue: number; due: number }[];
  byMode: { mode: "upi" | "cash" | "unknown"; total: number; count: number }[];
};
