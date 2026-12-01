import { writer } from "@/lib/server/auth"
import { answer, jsonBody } from "@/lib/server/body"
import { saveToo } from "@/lib/server/trips"

/** Body: {"place": "<saved place id from the trip>"}. Saves a co-traveler's place as the caller's too. */
export async function POST(req: Request, ctx: RouteContext<"/api/trips/[id]/saved">) {
  const who = await writer(req)
  if (!who) return new Response(null, { status: 401 })
  const id = (await ctx.params).id
  return answer(async () => saveToo(id, (await jsonBody(req)).place, who), 201)
}
