/**
 * Re-encrypt every stored device password / pattern from one DEVICE_SECRET_KEY to another.
 *   OLD_DEVICE_SECRET_KEY=... NEW_DEVICE_SECRET_KEY=... npx tsx scripts/rotate-device-key.ts
 * Runs in one transaction; aborts (changing nothing) if any value fails to decrypt with the old key.
 * Afterwards set DEVICE_SECRET_KEY to the new key wherever the app runs, and redeploy.
 */
import "dotenv/config";
import { eq, isNotNull, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as s from "../src/db/schema";
import { databaseUrl } from "../src/db/url";
import { decryptSecret, encryptSecret } from "../src/lib/crypto-core";

const OLD = process.env.OLD_DEVICE_SECRET_KEY;
const NEW = process.env.NEW_DEVICE_SECRET_KEY;
if (!OLD || !NEW) throw new Error("Set OLD_DEVICE_SECRET_KEY and NEW_DEVICE_SECRET_KEY.");
if (OLD === NEW) throw new Error("Old and new keys are the same.");

const client = postgres(databaseUrl("migrate"), { max: 1, prepare: false });
const db = drizzle(client, { schema: s });

async function main() {
  const n = await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: s.tickets.id, no: s.tickets.jobSheetNo, pw: s.tickets.devicePasswordEnc, pat: s.tickets.securityPatternEnc, acc: s.tickets.deviceAccountEnc })
      .from(s.tickets)
      .where(or(isNotNull(s.tickets.devicePasswordEnc), isNotNull(s.tickets.securityPatternEnc), isNotNull(s.tickets.deviceAccountEnc)));
    for (const r of rows) {
      let pw: string | null, pat: string | null, acc: string | null;
      try {
        pw = decryptSecret(r.pw, OLD);
        pat = decryptSecret(r.pat, OLD);
        acc = decryptSecret(r.acc, OLD);
      } catch {
        throw new Error(`${r.no}: cannot decrypt with OLD key — nothing was changed.`);
      }
      await tx
        .update(s.tickets)
        .set({ devicePasswordEnc: encryptSecret(pw, NEW), securityPatternEnc: encryptSecret(pat, NEW), deviceAccountEnc: encryptSecret(acc, NEW) })
        .where(eq(s.tickets.id, r.id));
    }
    return rows.length;
  });
  console.log(`Re-encrypted credentials on ${n} job sheet(s).`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
