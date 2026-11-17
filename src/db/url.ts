/**
 * Resolve the Postgres connection string from whichever variables the host provides.
 *  - Local: DATABASE_URL (.env)
 *  - Vercel + Supabase integration: POSTGRES_URL (transaction pooler, :6543) for the app,
 *    POSTGRES_URL_NON_POOLING (session pooler / direct) for migrations.
 * Pooler-only query params that Postgres itself rejects are stripped.
 * Plain module (no server-only) so drizzle.config and seed scripts can use it too.
 */
export function databaseUrl(kind: "runtime" | "migrate" = "runtime"): string {
  const env = process.env;
  const raw =
    kind === "migrate"
      ? (env.DATABASE_URL_UNPOOLED ?? env.POSTGRES_URL_NON_POOLING ?? env.DATABASE_URL ?? env.POSTGRES_URL)
      : (env.DATABASE_URL ?? env.POSTGRES_URL);
  if (!raw) throw new Error("No database configured: set DATABASE_URL (or POSTGRES_URL from the Supabase integration).");
  const url = new URL(raw);
  for (const p of ["supa", "pgbouncer"]) url.searchParams.delete(p);
  return url.toString();
}
