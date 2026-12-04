import { writer } from "@/lib/server/auth"
import { InputError, deletePerson } from "@/lib/server/trips"

/** Deletes the signed-in person's account and everything that is theirs alone. Not the owner's. */
export async function DELETE(req: Request) {
  const who = await writer(req)
  if (!who) return new Response(null, { status: 401 })
  if (who.owner) return Response.json({ error: "the owner cannot be deleted" }, { status: 403 })
  try {
    deletePerson(who.id)
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: 422 })
    throw error
  }
  return new Response(null, { status: 204 })
}
