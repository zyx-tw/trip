import { issueNonce } from "@/lib/server/apple"
import { appleSignIn } from "@/lib/server/auth"

const MAX_BODY = 8 * 1024

/** The body, or null once it passes MAX_BODY bytes; stops reading there. */
async function readCapped(req: Request): Promise<string | null> {
  const chunks: Uint8Array[] = []
  let size = 0
  if (req.body) {
    for await (const chunk of req.body) {
      size += chunk.byteLength
      if (size > MAX_BODY) return null
      chunks.push(chunk)
    }
  }
  return Buffer.concat(chunks).toString("utf8")
}

/** A nonce for one Sign in with Apple: the app hands its SHA-256 (hex) to Apple. */
export function GET() {
  const nonce = issueNonce()
  if (!nonce) return new Response(null, { status: 503 })
  return Response.json({ nonce }, { headers: { "cache-control": "no-store" } })
}

/** Body: {"identity_token": "...", "nonce": "...", "name": "..."}; name counts only for a new person. */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY)
    return new Response(null, { status: 413 })
  let body: { identity_token?: unknown; nonce?: unknown; name?: unknown }
  try {
    const raw = await readCapped(req)
    if (raw === null) return new Response(null, { status: 413 })
    body = JSON.parse(raw) as typeof body
  } catch {
    return Response.json({ error: "send JSON" }, { status: 400 })
  }
  const result = await appleSignIn(body ?? {})
  if ("error" in result)
    return Response.json({ error: result.error }, { status: result.status })
  return Response.json(result, { headers: { "cache-control": "no-store" } })
}
