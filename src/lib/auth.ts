import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin, bearer } from "better-auth/plugins";
import { headers } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { ac, roles, type Role } from "./permissions";

// On Vercel, fall back to the system-provided domains so preview and production both work.
const host = (h?: string) => (h ? `https://${h}` : undefined);
const baseURL = process.env.BETTER_AUTH_URL ?? host(process.env.VERCEL_PROJECT_PRODUCTION_URL);
const trustedOrigins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
  .map(host)
  .filter((o): o is string => !!o);

export const auth = betterAuth({
  baseURL,
  trustedOrigins,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true, // staff accounts are created by Admin only
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 12, // one working day
    updateAge: 60 * 60,
  },
  user: {
    additionalFields: {
      phone: { type: "string", required: false, input: false },
      branchId: { type: "string", required: false, input: false },
    },
  },
  plugins: [
    admin({ ac, roles, defaultRole: "technician", adminRoles: ["admin"] }),
    bearer(), // mobile app: Authorization: Bearer <session token>
    nextCookies(), // must be last
  ],
});

export type Session = typeof auth.$Infer.Session;

/** Current session (deduped per request). */
export const getSession = cache(async () => {
  await connection(); // staff pages are per-request; also allows Date.now() etc. afterwards
  return auth.api.getSession({ headers: await headers() });
});

/**
 * Server-side guard for pages, layouts and server actions. The proxy only does
 * an optimistic cookie check; real authorization happens here.
 */
export async function requireRole(...allowed: Role[]) {
  const session = await getSession();
  if (!session) redirect("/login");
  const role = session.user.role as Role;
  if (session.user.banned || (allowed.length && !allowed.includes(role))) redirect("/login?denied=1");
  return { ...session, role };
}
