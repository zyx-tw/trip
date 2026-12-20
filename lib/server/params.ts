// Query parameters the app APIs share.

/** "lat,lng" with both in range; null for anything else. */
export function point(
  value: string | null
): { lat: number; lng: number } | null {
  const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(value ?? "")
  const [lat, lng] = m ? [Number(m[1]), Number(m[2])] : [NaN, NaN]
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}

/** A real calendar day, YYYY-MM-DD. */
const isDay = (v: string) => {
  const d = new Date(`${v}T00:00:00Z`)
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    !Number.isNaN(d.getTime()) &&
    d.toISOString().startsWith(v)
  )
}
/** A clock time, HH:MM. */
const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)

/**
 * The day and time asked for, now in the time zone when absent (to the minute,
 * so no train that has already left comes back); null when either is malformed.
 */
export function when(
  q: URLSearchParams,
  timeZone: string
): { day: string; time: string } | null {
  const now = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date())
  const day = q.get("day") ?? now.slice(0, 10)
  const time = q.get("time") ?? now.slice(11, 16)
  return isDay(day) && isTime(time) ? { day, time } : null
}
