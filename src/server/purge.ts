import "server-only";
import { and, isNotNull, isNull, lt, or } from "drizzle-orm";
import { db } from "@/db";
import { tickets } from "@/db/schema";
import { CREDENTIAL_RETENTION_DAYS } from "@/lib/job-sheet";

/**
 * Erase device passwords / patterns for jobs closed (delivered, returned,
 * cancelled) more than CREDENTIAL_RETENTION_DAYS ago. Idempotent.
 * Runs daily via cron (/api/cron/purge-credentials) and opportunistically
 * when the Front Desk dashboard loads, so it never depends on cron alone.
 */
export async function purgeExpiredCredentials() {
  const cutoff = new Date(Date.now() - CREDENTIAL_RETENTION_DAYS * 86_400_000);
  const rows = await db
    .update(tickets)
    .set({ devicePasswordEnc: null, securityPatternEnc: null, deviceAccountEnc: null, credentialsPurgedAt: new Date() })
    .where(
      and(
        lt(tickets.closedAt, cutoff),
        isNull(tickets.credentialsPurgedAt),
        or(isNotNull(tickets.devicePasswordEnc), isNotNull(tickets.securityPatternEnc), isNotNull(tickets.deviceAccountEnc)),
      ),
    )
    .returning({ id: tickets.id });
  return rows.length;
}
