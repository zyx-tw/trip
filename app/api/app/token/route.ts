import { appSignOut, appToken } from "@/lib/server/auth"

const MAX_BODY = 1024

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

/** Body: {"code": "...", "verifier": "..."}, the code from /app/link and the PKCE verifier behind its challenge. */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return new Response(null, { status: 413 })
  let body: { code?: unknown; verifier?: unknown }
  try {
    const raw = await readCapped(req)
    if (raw === null) return new Response(null, { status: 413 })
    body = JSON.parse(raw) as typeof body
  } catch {
    return Response.json({ error: "send JSON" }, { status: 400 })
  }
  const issued = appToken(body?.code, body?.verifier)
  if (!issued)
    return Response.json(
      { error: "the code is wrong, used or expired; sign in again" },
      { status: 400 }
    )
  return Response.json(issued, { headers: { "cache-control": "no-store" } })
}

/** Signs the app out: its token stops working. */
export function DELETE(req: Request) {
  return new Response(null, { status: appSignOut(req) ? 204 : 401 })
}
