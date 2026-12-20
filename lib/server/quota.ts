import type { Viewer } from "./auth"

// Daily caps on what costs money or leans on someone else's server, per person. The owner has none.
// Anyone with an Apple ID may sign up, so these keep one stranger from spending the month's budget.
export const DAILY = {
  /** A shared post: one Claude call; its place lookups count under places and place. Counted in the shares table. */
  share: 30,
  /** find_place: Google Places and Apple Maps. */
  places: 100,
  /** Place details: Google Places. */
  place: 200,
  /** Reading an Instagram or Threads post. */
  post: 60,
  /** Routes and departures: Transitous and OSRM, both run by volunteers. */
  transit: 300,
} as const

const DAY_MS = 86_400_000
const g = globalThis as unknown as {
  tripQuota?: Map<string, { day: number; used: number }>
}
/** Counts per person and kind for the current day. A restart forgets them. */
const counts = (g.tripQuota ??= new Map())

/** Counts one use; false once the person has used up today's cap. */
export function allow(who: Viewer, kind: keyof typeof DAILY): boolean {
  if (who.owner) return true
  const day = Math.floor(Date.now() / DAY_MS)
  const key = `${who.id}\n${kind}`
  const entry = counts.get(key)
  if (!entry || entry.day !== day) {
    if (counts.size > 50_000) counts.clear()
    counts.set(key, { day, used: 1 })
    return true
  }
  if (entry.used >= DAILY[kind]) return false
  entry.used++
  return true
}

/** Thrown where a cap is counted deep inside a request; the route answers 429. */
export class LimitError extends Error {
  constructor() {
    super("daily limit reached; try again tomorrow")
  }
}

export const tooMany = () =>
  Response.json(
    { error: "daily limit reached; try again tomorrow" },
    { status: 429 }
  )
