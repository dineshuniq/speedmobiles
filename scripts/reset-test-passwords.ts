/**
 * TEST ENVIRONMENTS ONLY: set every staff login to the same password.
 *   TEST_PASSWORD=Speed@123 npx tsx scripts/reset-test-passwords.ts
 * Refuses to run without an explicit TEST_PASSWORD.
 */
import "dotenv/config";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as s from "../src/db/schema";
import { databaseUrl } from "../src/db/url";

const password = process.env.TEST_PASSWORD;
if (!password || password.length < 8) throw new Error("Set TEST_PASSWORD (8+ chars).");

const client = postgres(databaseUrl("migrate"), { max: 1, prepare: false });
const db = drizzle(client, { schema: s });

async function main() {
  const hash = await hashPassword(password!);
  const rows = await db
    .update(s.accounts)
    .set({ password: hash })
    .where(eq(s.accounts.providerId, "credential"))
    .returning({ userId: s.accounts.userId });
  await db.delete(s.sessions); // sign everyone out so the new password applies
  const users = await db.select({ email: s.users.email, role: s.users.role }).from(s.users);
  console.log(`Reset ${rows.length} logins:`);
  for (const u of users) console.log(`  ${u.role.padEnd(11)} ${u.email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
