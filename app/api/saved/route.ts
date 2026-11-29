import { viewer } from "@/lib/server/auth"
import { listSaved } from "@/lib/server/trips"

/** The caller's saved places in every country; ?near=lat,lng sorts them nearest first. */
export async function GET(req: Request) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  const [lat, lng] = (new URL(req.url).searchParams.get("near") ?? "")
    .split(",")
    .map(Number)
  const near =
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
      ? { lat, lng }
      : undefined
  return Response.json(
    { places: listSaved(who, near) },
    { headers: { "cache-control": "no-store" } }
  )
}
