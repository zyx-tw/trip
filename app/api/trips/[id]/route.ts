import { canSee, viewer } from "@/lib/server/auth"
import { getTrip } from "@/lib/server/trips"

export async function GET(req: Request, ctx: RouteContext<"/api/trips/[id]">) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  const id = (await ctx.params).id
  // A trip someone may not see answers like one that does not exist.
  const trip = canSee(who, id) ? getTrip(id, who) : null
  if (!trip) return new Response(null, { status: 404 })
  return Response.json(trip, { headers: { "cache-control": "no-store" } })
}
