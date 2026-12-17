import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { accounts, users, verifications } from "@/db/schema";

/**
 * One-time links that let someone create their own administrator account.
 * Only the SHA-256 of the token is stored, as a row in `verifications`:
 *   identifier = "admin-invite:<sha256 hex>", value = "admin", expires_at = last moment it works.
 */
const keyOf = (token: string) => `admin-invite:${createHash("sha256").update(token).digest("hex")}`;
const usable = (token: string) => and(eq(verifications.identifier, keyOf(token)), gt(verifications.expiresAt, new Date()));

export async function inviteIsOpen(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
  return !!(await db.query.verifications.findFirst({ where: usable(token), columns: { id: true } }));
}

export async function acceptInvite(token: string, p: { email: string; name: string; password: string }): Promise<"ok" | "closed" | "taken"> {
  const password = await hashPassword(p.password);
  return db.transaction(async (tx) => {
    const taken = await tx.query.users.findFirst({ where: eq(users.email, p.email), columns: { id: true } });
    // Deleting the row is what spends the link, so two people submitting at once can't both get in.
    if (taken) return (await tx.query.verifications.findFirst({ where: usable(token), columns: { id: true } })) ? "taken" : "closed";
    const spent = await tx.delete(verifications).where(usable(token)).returning({ id: verifications.id });
    if (!spent.length) return "closed";
    const userId = randomUUID();
    await tx.insert(users).values({ id: userId, name: p.name, email: p.email, role: "admin", emailVerified: true });
    await tx.insert(accounts).values({ id: randomUUID(), userId, accountId: userId, providerId: "credential", password });
    return "ok";
  });
}
