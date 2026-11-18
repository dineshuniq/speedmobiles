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

export type Role = "admin" | "front_desk" | "technician";
export type Me = { id: string; name: string; role: Role; branch: { id: string; name: string } | null };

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
  estimatedCost: number | null;
  finalAmount: number | null;
  advancePaid: number;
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
  parts: { id: string; name: string; quantity: number; unitPrice: number | null; inventoryItemId: string | null }[];
  events: { id: string; type: string; visibility: "internal" | "customer"; body: string | null; createdAt: string; author: { name: string } | null }[];
  tags: { id: string; kind: string; acknowledgedAt: string | null; taggedUser: { id: string; name: string } }[];
  credentials: { hasPassword: boolean; hasPattern: boolean; purged: boolean; lastViewed: { at: string; by: string | null } | null };
  statusUrl: string | null;
  caps: Caps;
};

export type Tech = { id: string; name: string; branchId: string | null; branchName: string | null };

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
};

export type InventoryDetail = Omit<InventoryRow, "branchName"> & {
  notes: string | null;
  branch: { id: string; name: string };
  movements: { id: string; change: number; quantityAfter: number; reason: "stock_in" | "used" | "returned" | "adjustment"; note: string | null; createdAt: string; author: string | null; jobSheetNo: string | null }[];
};
