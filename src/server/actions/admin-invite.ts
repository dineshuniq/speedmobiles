"use server";

import { z } from "zod";
import { loginEmail } from "@/lib/login-id";
import { clientIp, hashIp, rateLimit } from "@/lib/request";
import { acceptInvite } from "../services/admin-invite";

export type InviteState = { done?: string; message?: string; errors?: Record<string, string[] | undefined>; fields?: { username: string; name: string } } | null;

const schema = z.object({
  username: z
    .string()
    .trim()
    .min(3, "At least 3 characters.")
    .max(120, "Too long.")
    .refine((v) => /^[a-z0-9._-]+$/i.test(v) || z.email().safeParse(v).success, "Use letters, numbers, dots or dashes, with no spaces."),
  name: z.string().trim().min(2, "Enter your name.").max(80, "Too long."),
  password: z.string().min(8, "At least 8 characters.").max(128, "Too long."),
});

/** Public by design: the one-time token in the link is the permission. */
export async function createAdminFromInvite(token: string, _prev: InviteState, form: FormData): Promise<InviteState> {
  const fields = { username: String(form.get("username") ?? ""), name: String(form.get("name") ?? "") };
  if (!rateLimit(`invite:${hashIp(await clientIp())}`, 15, 15 * 60_000).ok) return { fields, message: "Too many attempts. Please wait a few minutes." };
  const p = schema.safeParse({ ...fields, password: String(form.get("password") ?? "") });
  if (!p.success) return { fields, errors: z.flattenError(p.error).fieldErrors };
  if (p.data.password.toLowerCase() === p.data.username.toLowerCase()) return { fields, errors: { password: ["Choose a password that isn’t your username."] } };
  const r = await acceptInvite(token, { email: loginEmail(p.data.username), name: p.data.name, password: p.data.password });
  if (r === "taken") return { fields, errors: { username: ["That username is taken. Try another."] } };
  if (r === "closed") return { fields, message: "This link has already been used or has expired. Ask for a new one." };
  return { done: p.data.username.toLowerCase() };
}
