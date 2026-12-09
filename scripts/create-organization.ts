/**
 * Set up a NEW, separate organization: its own empty database, first branch and
 * super-admin login. Use it once, on the new organization's database only.
 *
 *   ORG_DATABASE_URL="<new database, direct/non-pooled connection>" npm run org:create
 *
 * It reads ONLY ORG_DATABASE_URL (never DATABASE_URL / POSTGRES_URL from .env), so it
 * cannot pick up the existing shop's database by accident.
 *
 * Safety: it refuses to run on any database that already has staff, customers or
 * job sheets, so it can never touch an existing shop's data. It shows the database
 * host and asks you to type it back before changing anything.
 *
 * The password is typed at a hidden prompt (or ORG_ADMIN_PASSWORD for CI). It is
 * never printed, logged or written to disk; only its hash is stored.
 */
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { hashPassword } from "better-auth/crypto";
import { count, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "../src/db/schema";

const url = process.env.ORG_DATABASE_URL ?? "";
if (!url) {
  console.error("Set ORG_DATABASE_URL to the NEW organization's database (Supabase: Connect → Direct connection / Session pooler).");
  process.exit(1);
}
const host = (() => {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? `:${u.port}` : ""}${u.pathname}`;
  } catch {
    return "(unreadable DATABASE_URL)";
  }
})();

function ask(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    // Echo nothing while the password is typed.
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (s.startsWith(question)) process.stdout.write(question);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (a) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(a.trim());
    }),
  );
}

async function main() {
  console.log(`\nNew organization setup\nDatabase: ${host}\n`);

  const client = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  const db = drizzle(client, { schema });
  try {
    // 1. Guard: only an empty database (no staff, customers or jobs) is accepted.
    const hasTables = await db.execute<{ ok: boolean }>(sql`select to_regclass('public.users') is not null as ok`);
    if (hasTables[0]?.ok) {
      const [[u], [c], [t]] = await Promise.all([
        db.select({ n: count() }).from(schema.users),
        db.select({ n: count() }).from(schema.customers),
        db.select({ n: count() }).from(schema.tickets),
      ]);
      if (u.n || c.n || t.n) {
        throw new Error(
          `This database already has ${u.n} staff, ${c.n} customers and ${t.n} job sheets: it belongs to an existing organization. Nothing was changed.`,
        );
      }
    }

    // 2. Details (env vars skip the questions).
    const orgName = process.env.ORG_NAME || (await ask("Business name (printed on job sheets): "));
    const branchName = process.env.ORG_BRANCH_NAME || (await ask("First branch name (e.g. Anna Nagar): "));
    const code = (process.env.ORG_BRANCH_CODE || (await ask("Branch code for Job IDs, 2-5 letters (e.g. ANN): "))).toUpperCase();
    const name = process.env.ORG_ADMIN_NAME || (await ask("Super-admin full name: "));
    const email = (process.env.ORG_ADMIN_EMAIL || (await ask("Super-admin email (sign-in): "))).toLowerCase();
    let password = process.env.ORG_ADMIN_PASSWORD ?? "";
    if (!password) {
      password = await ask("Super-admin password (hidden, 10+ characters): ", true);
      if (password !== (await ask("Type the password again: ", true))) throw new Error("Passwords don't match. Nothing was changed.");
    }

    if (orgName.length < 2 || branchName.length < 2 || name.length < 2) throw new Error("Business, branch and admin names are required.");
    if (!/^[A-Z]{2,5}$/.test(code)) throw new Error("Branch code must be 2-5 letters.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email.");
    if (password.length < 10) throw new Error("Use a password of at least 10 characters.");

    if (!process.env.ORG_CONFIRM) {
      const typed = await ask(`\nType the database host (${host.split("/")[0]}) to confirm: `);
      if (typed !== host.split("/")[0]) throw new Error("Host didn't match. Nothing was changed.");
    }

    // 3. Schema: apply every migration (a fresh database gets all tables).
    console.log("Applying database migrations…");
    await migrate(db, { migrationsFolder: "drizzle" });

    // 4. First branch + super-admin, all or nothing.
    await db.transaction(async (tx) => {
      const [{ n }] = await tx.select({ n: count() }).from(schema.users);
      if (n) throw new Error("Someone else just created a login here. Nothing was changed.");
      await tx.insert(schema.branches).values({
        name: branchName,
        displayName: orgName,
        jobSheetPrefix: `${code}${new Date().getFullYear()}`,
        locationCode: code,
        invoicePrefix: `${code}-INV`,
      });
      const userId = randomUUID();
      await tx.insert(schema.users).values({ id: userId, name, email, role: "admin", emailVerified: true });
      await tx.insert(schema.accounts).values({ id: randomUUID(), userId, accountId: userId, providerId: "credential", password: await hashPassword(password) });
    });

    console.log(`\nDone. "${orgName}" is ready.\n  Branch: ${branchName} (${code})\n  Super-admin: ${email} (the password you typed)\n`);
    console.log("Sign in, then add more branches in Settings → Branches and staff in Settings → Staff & access.");
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(`\n${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
