import { config } from "@/lib/server/config"

// Names the zyx app as this site's own, so iOS hands it the sign-in callback at /app/done.
export function GET() {
  const team = config().appleTeamId
  if (!team) return new Response(null, { status: 404 })
  return Response.json({ webcredentials: { apps: [`${team}.tw.zyx.app`, `${team}.tw.zyx.trip`] } })
}
