import { viewer } from "@/lib/server/auth"
import { point } from "@/lib/server/params"
import { listSaved } from "@/lib/server/trips"

/** The caller's saved places in every country; ?near=lat,lng sorts them nearest first. */
export async function GET(req: Request) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  const near = point(new URL(req.url).searchParams.get("near")) ?? undefined
  return Response.json(
    { places: listSaved(who, near) },
    { headers: { "cache-control": "no-store" } }
  )
}
