/**
 * Seeds the two real Speed Mobiles branches and a bootstrap Admin account.
 * Idempotent: safe to run repeatedly.
 *   npm run db:seed
 * Admin credentials come from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env.
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { databaseUrl } from "../src/db/url";

const client = postgres(databaseUrl("migrate"), { max: 1, prepare: false });
const db = drizzle(client, { schema });

async function main() {
  // Branches — header from the Tambaram paper job sheet; phones from speedmobileservice.in/contact.
  // TODO(client): confirm Pallavaram's job-sheet prefix, display name and address, and
  // each branch's next job-sheet number when going live (continue from the paper book).
  await db
    .insert(schema.branches)
    .values([
      {
        name: "Tambaram",
        displayName: "iPhone & iPad Repairs",
        addressLine: "Opp KVB bank west Tambaram",
        city: "Chennai",
        state: "Tamil Nadu",
        pincode: "600045",
        phone: "+91 84893 31199",
        altPhone: "+91 99401 66443",
        jobSheetPrefix: "S1800002026",
        jobSheetNextSeq: 1783, // last seen on paper: S1800002026/1782
        locationCode: "TBM",
        invoicePrefix: "TBM-INV",
      },
      {
        name: "Pallavaram",
        city: "Chennai",
        state: "Tamil Nadu",
        phone: "+91 99401 88443",
        altPhone: "+91 99401 13443",
        jobSheetPrefix: "PLV2026", // placeholder until the real prefix is confirmed
        locationCode: "PLV",
        invoicePrefix: "PLV-INV",
      },
    ])
    .onConflictDoNothing({ target: schema.branches.jobSheetPrefix });

  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set — skipping admin user.");
    return;
  }

  const existing = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (existing) {
    console.log(`Admin ${email} already exists.`);
    return;
  }

  const userId = randomUUID();
  await db.insert(schema.users).values({ id: userId, name: "Administrator", email, role: "admin", emailVerified: true });
  await db.insert(schema.accounts).values({
    id: randomUUID(),
    userId,
    accountId: userId,
    providerId: "credential",
    password: await hashPassword(password),
  });
  console.log(`Created admin ${email}.`);
}

main()
  .then(() => console.log("Seed complete."))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
