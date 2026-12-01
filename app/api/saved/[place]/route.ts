import { writer } from "@/lib/server/auth"
import { answer } from "@/lib/server/body"
import { unsave } from "@/lib/server/trips"

/** Takes a place off the caller's saved places; others who saved it keep theirs. */
export async function DELETE(req: Request, ctx: RouteContext<"/api/saved/[place]">) {
  const who = await writer(req)
  if (!who) return new Response(null, { status: 401 })
  const { place } = await ctx.params
  return answer(() => unsave(place, who))
}
