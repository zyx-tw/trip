import { resolve } from "node:path"
import type { JWK } from "jose"
import authKey from "./auth-key.json"

export type Config = {
  data: string
  origin: string
  /** Where sign-in happens. */
  authOrigin: string
  /** auth.zyx.tw's public key, pinned in auth-key.json. */
  authKey: JWK
  /** The bearer token for MCP clients. MCP is off when unset. */
  token: string | null
  /**
   * A second bearer token that only reads: trips, photos, stations and routes.
   * For apps that keep a token on a phone, where the MCP token would be too much.
   */
  readToken: string | null
  /**
   * Development only: every request counts as signed in. Refused when
   * NODE_ENV is production, so a stray env var cannot open the real site.
   */
  openDev: boolean
  /** A Google Places API key; find_place asks Google when set. */
  googlePlacesKey: string | null
  /** An Apple Maps Server API key; find_place asks Apple Maps when set. */
  appleMaps: { teamId: string; keyId: string; key: string } | null
  /** The Apple developer team of the zyx app; apple-app-site-association names its app with it. */
  appleTeamId: string | null
  /** A Claude API key; without it every shared post fails. */
  anthropicKey: string | null
  /** The trip app's bundle id: the audience of the Apple identity tokens it sends. */
  appleClientId: string
  /** Whether an Apple ID nobody has used here before may sign up. Off: only known Apple IDs sign in. */
  appleSignUp: boolean
}

let cached: Config | undefined

export function config(
  env: Record<string, string | undefined> = process.env
): Config {
  if (cached) return cached
  const token = env.TRIP_TOKEN?.trim() || null
  if (token && token.length < 32)
    throw new Error("TRIP_TOKEN must be at least 32 characters")
  const readToken = env.TRIP_READ_TOKEN?.trim() || null
  if (readToken && readToken.length < 32)
    throw new Error("TRIP_READ_TOKEN must be at least 32 characters")
  if (readToken && readToken === token)
    throw new Error("TRIP_READ_TOKEN must differ from TRIP_TOKEN")
  const openDev = env.TRIP_OPEN_DEV === "1"
  if (openDev && env.NODE_ENV === "production")
    throw new Error("TRIP_OPEN_DEV is for development only")
  const apple = [
    env.TRIP_APPLE_TEAM_ID,
    env.TRIP_APPLE_MAPS_KEY_ID,
    env.TRIP_APPLE_MAPS_KEY,
  ].map((v) => v?.trim() || "")
  // The team id alone is enough for the app's sign-in; Apple Maps needs all three.
  if ((apple[1] || apple[2]) && !apple.every(Boolean))
    throw new Error(
      "Apple Maps needs TRIP_APPLE_TEAM_ID, TRIP_APPLE_MAPS_KEY_ID and TRIP_APPLE_MAPS_KEY together"
    )
  cached = {
    data: resolve(env.TRIP_DATA ?? "./data"),
    origin: (env.TRIP_ORIGIN ?? "http://localhost:3530").replace(/\/$/, ""),
    authOrigin: env.TRIP_AUTH_ORIGIN ?? "https://auth.zyx.tw",
    authKey: authKey as JWK,
    token,
    readToken,
    openDev,
    googlePlacesKey: env.TRIP_GOOGLE_PLACES_KEY?.trim() || null,
    anthropicKey: env.TRIP_ANTHROPIC_KEY?.trim() || null,
    appleMaps: apple.every(Boolean)
      ? { teamId: apple[0], keyId: apple[1], key: apple[2] }
      : null,
    appleTeamId: apple[0] || null,
    appleClientId: env.TRIP_APPLE_CLIENT_ID?.trim() || "tw.zyx.trip",
    appleSignUp: env.TRIP_APPLE_SIGNUP !== "0",
  }
  return cached
}
