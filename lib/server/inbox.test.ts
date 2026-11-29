import { expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database and no Claude key: shares are stored, then fail to read.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-inbox-"))
process.env.TRIP_TOKEN = "t".repeat(40)
process.env.TRIP_READ_TOKEN = "r".repeat(40)
const { db } = await import("./db")
const { viewer, writer } = await import("./auth")
const trips = await import("./trips")
const { addShare, listShares } = await import("./inbox")

db().prepare("insert into users (id, name, seen_at) values ('u-mika', 'Mika', 0)").run()
trips.saveTrip({ id: "tokyo", title: "東京", country: "jp", start_date: "2027-01-04", end_date: "2027-01-11" })
const owner = { id: "owner", owner: true }
const mika = { id: "u-mika", owner: false }
const ask = (token: string) => new Request("https://trip.test/api/trips/tokyo/shares", { method: "POST", headers: { authorization: `Bearer ${token}` } })

test("the read-only token reads but never writes", async () => {
  expect(await viewer(ask("r".repeat(40)))).toEqual(owner)
  expect(await writer(ask("r".repeat(40)))).toBeNull()
  expect(await writer(ask("t".repeat(40)))).toEqual(owner)
})

test("a share needs a url or a text, and an https url", () => {
  expect(() => addShare(owner, "tokyo", {})).toThrow("url, a text, or both")
  expect(() => addShare(owner, "tokyo", { url: "http://www.instagram.com/p/A/" })).toThrow("https")
  expect(() => addShare(owner, "nowhere", { text: "x" })).toThrow("no trip")
})

test("a share waits, then fails plainly without a Claude key", async () => {
  const share = addShare(owner, "tokyo", { text: "📍 矢口書店" })
  expect(share).toMatchObject({ status: "waiting", by: "owner", text: "📍 矢口書店" })
  await Bun.sleep(20)
  expect(listShares("tokyo")[0]).toMatchObject({ id: share.id, status: "failed", error: "no Claude API key on the server" })
})

test("one person sends at most 30 shares an hour", () => {
  for (let i = 0; i < 30; i++) addShare(mika, "tokyo", { text: `place ${i}` })
  expect(() => addShare(mika, "tokyo", { text: "one more" })).toThrow("at most 30")
  expect(() => addShare(owner, "tokyo", { text: "owner still can" })).not.toThrow()
})
