import { allow, tooMany } from "@/lib/server/quota"
import { viewer } from "@/lib/server/auth"
import { readPost } from "@/lib/server/lookup"
import { InputError } from "@/lib/server/trips"

/** The text and pictures of an Instagram or Threads post: /api/post?url=... */
export async function GET(req: Request) {
  const who = await viewer(req)
  if (!who) return new Response(null, { status: 401 })
  if (!allow(who, "post")) return tooMany()
  try {
    return Response.json(await readPost(new URL(req.url).searchParams.get("url")), { headers: { "cache-control": "private, max-age=3600" } })
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: 422 })
    throw error
  }
}
