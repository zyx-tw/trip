import { canSee, viewer, writer } from "@/lib/server/auth"
import { addShare, listShares, resume } from "@/lib/server/inbox"
import { InputError, getTrip } from "@/lib/server/trips"

// The trip's inbox: shared posts on their way to becoming saved places.

export async function GET(req: Request, ctx: RouteContext<"/api/trips/[id]/shares">) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  const id = (await ctx.params).id
  if (!canSee(who, id) || !getTrip(id)) return new Response(null, { status: 404 })
  resume()
  return Response.json({ shares: listShares(id) }, { headers: { "cache-control": "no-store" } })
}

/** Body: {"url": "https://...", "text": "..."}, either or both. Answers 202 at once; the share reads in the background. */
export async function POST(req: Request, ctx: RouteContext<"/api/trips/[id]/shares">) {
  const who = await writer(req)
  if (!who) return new Response(null, { status: 401 })
  const id = (await ctx.params).id
  if (!canSee(who, id) || !getTrip(id)) return new Response(null, { status: 404 })
  if (!req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "send JSON" }, { status: 415 })
  let body: { url?: unknown; text?: unknown }
  try {
    body = (await req.json()) as typeof body
  } catch {
    return Response.json({ error: "send JSON" }, { status: 400 })
  }
  try {
    return Response.json(addShare(who, id, body ?? {}), { status: 202 })
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: 422 })
    throw error
  }
}
