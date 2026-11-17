import { timingSafeEqual } from "node:crypto";
import { purgeExpiredCredentials } from "@/server/purge";

/** Daily cron. Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const got = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const purged = await purgeExpiredCredentials();
  return Response.json({ purged });
}
