import { labelCopies, toRotation, toTspl } from "@/lib/labels";
import { DESK_ROLES } from "@/lib/permissions";
import { getActor, scopeOf, ticketCaps } from "@/server/access";
import { labelDataFor, labelSpecFor } from "@/server/queries/labels";
import { getTicketDetail } from "@/server/queries/tickets";

/** Raw TSPL program for a job's labels (TSC TTP-450 and other TSPL printers). */
export async function GET(req: Request, ctx: RouteContext<"/print/label/[id]/tspl">) {
  const actor = await getActor(...DESK_ROLES);
  const { id } = await ctx.params;
  const notFound = () => new Response("Not found", { status: 404 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return notFound();
  const t = await getTicketDetail(id);
  if (!t || !(await ticketCaps(actor, t)).print) return notFound();
  const url = new URL(req.url);
  const saved = await labelSpecFor(t.branchId, url.searchParams.get("template"), scopeOf(actor));
  const spec = { ...saved, rotation: toRotation(url.searchParams.get("angle"), saved.rotation) };
  const n = Number(url.searchParams.get("copies"));
  const copies = Number.isInteger(n) && n >= 1 && n <= 6 ? n : labelCopies(spec, t.deviceType);
  return new Response(toTspl(spec, labelDataFor(t), copies), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${t.jobSheetNo}.prn"`,
      "cache-control": "no-store",
    },
  });
}
