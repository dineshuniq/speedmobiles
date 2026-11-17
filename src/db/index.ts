import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { databaseUrl } from "./url";

// Reuse the connection across hot reloads in dev.
const globalForDb = globalThis as unknown as { pg?: ReturnType<typeof postgres> };

const client =
  globalForDb.pg ??
  postgres(databaseUrl(), {
    max: process.env.VERCEL ? 5 : 10,
    // Supabase's transaction pooler (:6543) does not support prepared statements…
    prepare: false,
    // …nor pipelined queries: when more queries are in flight than `max`, postgres.js
    // pipelines the extras onto busy connections and they never return through the
    // pooler (this hung the Front Desk dashboard on Vercel). One query per connection.
    max_pipeline: 1,
  });
if (process.env.NODE_ENV !== "production") globalForDb.pg = client;

export const db = drizzle(client, { schema, casing: "snake_case" });
export type DB = typeof db;
