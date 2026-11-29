import { viewer } from "@/lib/server/auth"
import { listTrips } from "@/lib/server/trips"

/** The trips the caller may see, newest first, without their places. */
export async function GET(req: Request) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  return Response.json(
    { trips: listTrips(who) },
    { headers: { "cache-control": "no-store" } }
  )
}
