import { expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database and no Claude key: shares are stored, then fail to read.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-inbox-"))
process.env.TRIP_TOKEN = "t".repeat(40)
process.env.TRIP_READ_TOKEN = "r".repeat(40)
const { db } = await import("./db")
// Bun runs test files in one process: another file may have read the config first.
Object.assign((await import("./config")).config(), {
  token: "t".repeat(40),
  readToken: "r".repeat(40),
})
const { viewer, writer } = await import("./auth")
const trips = await import("./trips")
const { addShare, listShares, resume } = await import("./inbox")

db()
  .prepare(
    "insert or ignore into users (id, name, seen_at) values ('u-inbox', 'Inbox', 0)"
  )
  .run()
trips.saveTrip({
  id: "tokyo",
  title: "東京",
  country: "jp",
  start_date: "2027-01-04",
  end_date: "2027-01-11",
})
const owner = { id: "owner", owner: true }
const mika = { id: "u-inbox", owner: false }
const ask = (token: string) =>
  new Request("https://trip.test/api/saved/shares", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  })

test("the read-only token reads but never writes", async () => {
  expect(await viewer(ask("r".repeat(40)))).toEqual(owner)
  expect(await writer(ask("r".repeat(40)))).toBeNull()
  expect(await writer(ask("t".repeat(40)))).toEqual(owner)
})

test("a share needs a url or a text, and an https url", () => {
  expect(() => addShare(owner, {})).toThrow("url, a text, or both")
  expect(() =>
    addShare(owner, { url: "http://www.instagram.com/p/A/" })
  ).toThrow("https")
})

test("a share is read at once, then fails plainly without a Claude key", async () => {
  const share = addShare(owner, { text: "📍 矢口書店" })
  expect(share).toMatchObject({
    status: "reading",
    by: "owner",
    text: "📍 矢口書店",
  })
  await Bun.sleep(20)
  expect(listShares(owner)[0]).toMatchObject({
    id: share.id,
    status: "failed",
    error: "no Claude API key on the server",
  })
})

test("a share that a restart cut off reads again, once at a time, and gives up after 3 tries", async () => {
  const share = addShare(owner, { text: "x" })
  await Bun.sleep(20)
  const set = db().prepare(
    "update shares set status = 'reading', attempts = ?, updated_at = 0 where id = ?"
  )
  set.run(1, share.id)
  resume()
  resume()
  await Bun.sleep(20)
  const row = () =>
    db()
      .prepare("select status, attempts from shares where id = ?")
      .get(share.id) as { status: string; attempts: number }
  expect(row()).toEqual({ status: "failed", attempts: 2 })
  set.run(3, share.id)
  resume()
  expect(listShares(owner).find((s) => s.id === share.id)?.error).toBe(
    "reading kept stopping"
  )
})

test("one person sends at most 30 shares an hour", () => {
  for (let i = 0; i < 30; i++) addShare(mika, { text: `place ${i}` })
  expect(() => addShare(mika, { text: "one more" })).toThrow("at most 30")
  expect(() => addShare(owner, { text: "owner still can" })).not.toThrow()
})

test("someone other than the owner sends at most 30 shares a day, counted from the table", async () => {
  const { LimitError } = await import("./quota")
  db()
    .prepare(
      "insert or ignore into users (id, name, seen_at) values ('daily', 'Daily', 0)"
    )
    .run()
  const daily = { id: "daily", owner: false }
  const twoHoursAgo = Date.now() - 2 * 3_600_000
  const put = db().prepare(
    "insert into shares (id, user_id, text, status, created_at, updated_at) values (?, 'daily', 'x', 'failed', ?, ?)"
  )
  for (let i = 0; i < 30; i++) put.run(`daily-${i}`, twoHoursAgo, twoHoursAgo)
  expect(() => addShare(daily, { text: "one more" })).toThrow(LimitError)
})

test("each person sees only their own inbox", () => {
  expect(listShares(mika).length).toBe(30)
  expect(listShares(owner).every((s) => s.by !== "Inbox")).toBe(true)
})

test("saved places belong to one person, worldwide, and show in trips of their country", () => {
  const [tokyo] = trips.addPlaces(
    null,
    [{ name: "矢口書店", lat: 35.696, lng: 139.757, country: "jp" }],
    owner
  )
  const [taipei] = trips.addPlaces(
    null,
    [{ name: "鼎泰豐", lat: 25.033, lng: 121.53, country: "tw" }],
    owner
  )
  const [hers] = trips.addPlaces(
    null,
    [{ name: "Mika's", lat: 35.7, lng: 139.7, country: "jp" }],
    mika
  )
  expect(tokyo).toMatchObject({ tripId: null, day: null, country: "jp" })
  expect(() =>
    trips.addPlaces(null, [{ name: "x", lat: 1, lng: 1 }], owner)
  ).toThrow("country")

  const mine = trips.getTrip("tokyo", owner)!.places.map((p) => p.id)
  expect(mine).toContain(tokyo.id)
  expect(mine).not.toContain(taipei.id)
  expect(mine).not.toContain(hers.id)
  // Mika is not on the trip: her saved places are hers, and the trip shows them only to her.
  expect(trips.getTrip("tokyo", mika)!.places.map((p) => p.id)).toContain(
    hers.id
  )

  const near = trips
    .listSaved(owner, { lat: 25.04, lng: 121.5 })
    .map((p) => p.id)
  expect(near.indexOf(taipei.id)).toBeLessThan(near.indexOf(tokyo.id))
})

test("a saved place moves into a trip with a day, and back out with day null", () => {
  const [p] = trips.addPlaces(
    null,
    [{ name: "神保町", lat: 35.695, lng: 139.758, country: "jp" }],
    owner
  )
  const planned = trips.updatePlace({
    id: p.id,
    trip: "tokyo",
    day: "2027-01-05",
  })
  expect(planned).toMatchObject({ tripId: "tokyo", day: "2027-01-05" })
  expect(trips.listSaved(owner).map((q) => q.id)).not.toContain(p.id)
  const back = trips.updatePlace({ id: p.id, day: null })
  expect(back).toMatchObject({ tripId: null, day: null, country: "jp" })
  expect(trips.listSaved(owner).map((q) => q.id)).toContain(p.id)
  expect(() => trips.updatePlace({ id: p.id, day: "2027-01-05" })).toThrow(
    "trip"
  )
})

test("shortening a trip sends places on lost days back to the owner's saved places", () => {
  trips.saveTrip({
    id: "short",
    title: "短",
    country: "jp",
    start_date: "2027-03-01",
    end_date: "2027-03-05",
  })
  const [p] = trips.addPlaces("short", [
    { name: "淺草寺", day: "2027-03-05", lat: 35.714, lng: 139.796 },
  ])
  trips.saveTrip({ id: "short", end_date: "2027-03-03" })
  expect(trips.listSaved(owner).find((q) => q.id === p.id)).toMatchObject({
    tripId: null,
    day: null,
    country: "jp",
  })
  trips.deleteTrip("short")
  expect(trips.listSaved(owner).map((q) => q.id)).toContain(p.id)
})

test("another person's saved place answers like a missing one", async () => {
  const { visibleTo } = await import("./photos")
  const url = "https://example.com/mika-only.jpg"
  const [hers] = trips.addPlaces(
    null,
    [
      {
        name: "Mika's café",
        lat: 35.7,
        lng: 139.7,
        country: "jp",
        photos: [url],
      },
    ],
    mika
  )
  expect(() => trips.updatePlace({ id: hers.id, note: "x" })).toThrow(
    "no place"
  )
  expect(() => trips.deletePlaces([hers.id])).toThrow("no place")
  expect(visibleTo(url, owner)).toBe(false)
  expect(visibleTo(url, mika)).toBe(true)
  expect(trips.updatePlace({ id: hers.id, note: "mine" }, mika).note).toBe(
    "mine"
  )
})

test("a saved place takes no dates", () => {
  expect(() =>
    trips.addPlaces(
      null,
      [{ name: "x", lat: 1, lng: 1, country: "jp", day: "2027-01-05" }],
      owner
    )
  ).toThrow("needs trip")
  expect(() =>
    trips.addPlaces(
      "tokyo",
      [{ name: "x", lat: 1, lng: 1, until: "2027-01-06" }],
      owner
    )
  ).toThrow("until needs day")
})
