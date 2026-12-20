import { InputError } from "./trips"

const MAX = 16 * 1024

/** A small JSON object from a request: InputError when it is not one or passes 16 KB. */
export async function jsonBody(req: Request): Promise<Record<string, unknown>> {
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    throw new InputError("send JSON")
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of req.body ?? []) {
    size += chunk.byteLength
    if (size > MAX) throw new InputError("too large")
    chunks.push(chunk)
  }
  let body: unknown
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"))
  } catch {
    throw new InputError("send JSON")
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    throw new InputError("send a JSON object")
  return body as Record<string, unknown>
}

/** Runs a write: 401 with no writer, 422 with what to fix for an InputError. */
export async function answer(
  run: () => unknown | Promise<unknown>,
  status = 200
): Promise<Response> {
  try {
    return Response.json(await run(), {
      status,
      headers: { "cache-control": "no-store" },
    })
  } catch (error) {
    if (error instanceof InputError)
      return Response.json({ error: error.message }, { status: 422 })
    throw error
  }
}
