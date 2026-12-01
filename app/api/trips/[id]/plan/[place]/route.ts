import { writer } from "@/lib/server/auth"
import { answer, jsonBody } from "@/lib/server/body"
import { changeMine, dropMine } from "@/lib/server/trips"

/** Body: {"day", "time", "position"}, any of them. Only a place the caller alone goes to. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/trips/[id]/plan/[place]">) {
  const who = await writer(req)
  if (!who) return new Response(null, { status: 401 })
  const { id, place } = await ctx.params
  return answer(async () => changeMine(id, place, await jsonBody(req), who))
}

export async function DELETE(req: Request, ctx: RouteContext<"/api/trips/[id]/plan/[place]">) {
  const who = await writer(req)
  if (!who) return new Response(null, { status: 401 })
  const { id, place } = await ctx.params
  return answer(() => dropMine(id, place, who))
}
