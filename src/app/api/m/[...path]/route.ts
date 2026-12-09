import { dispatch } from "@/server/mobile/api";

/**
 * Staff mobile app API (Expo). Native apps aren't subject to CORS; the allow-list
 * below only exists so the app's web build can talk to a dev server.
 */
const ALLOWED = (process.env.MOBILE_WEB_ORIGINS ?? "http://localhost:8081").split(",").map((s) => s.trim());

function withCors(req: Request, res: Response) {
  const origin = req.headers.get("origin");
  if (origin && ALLOWED.includes(origin)) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
  }
  return res;
}

async function handle(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  return withCors(req, await dispatch(req, path));
}

export function OPTIONS(req: Request) {
  return withCors(
    req,
    new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Max-Age": "600",
      },
    }),
  );
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
