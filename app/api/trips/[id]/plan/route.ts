import { writer } from "@/lib/server/auth"
import { answer, jsonBody } from "@/lib/server/body"
import { planSaved } from "@/lib/server/trips"

/** Body: {"place": "<saved place id>", "day": "YYYY-MM-DD", "time": "HH:MM"}. Plans it for the caller alone. */
export async function POST(req: Request, ctx: RouteContext<"/api/trips/[id]/plan">) {
  const who = await writer(req)
  if (!who) return new Response(null, { status: 401 })
  const id = (await ctx.params).id
  return answer(async () => planSaved(id, await jsonBody(req), who), 201)
}
