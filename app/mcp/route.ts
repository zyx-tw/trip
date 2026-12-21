import { hasToken } from "@/lib/server/auth"
import { handleMcp } from "@/lib/server/mcp"

// Machines only: the bearer token, never a cookie, so a page cannot drive MCP.
// RFC 6750: a 401 names the scheme, and invalid_token when a token was sent.
export async function POST(req: Request) {
  if (!hasToken(req))
    return new Response(null, {
      status: 401,
      headers: {
        "www-authenticate": req.headers.get("authorization")
          ? 'Bearer realm="trip", error="invalid_token"'
          : 'Bearer realm="trip"',
      },
    })
  return handleMcp(req)
}

export function GET() {
  return new Response(null, { status: 405, headers: { allow: "POST" } })
}
