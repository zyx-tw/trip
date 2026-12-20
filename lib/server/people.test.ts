import { expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database for this file, set before anything reads the config.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-people-"))
const { db } = await import("./db")
const { canSee } = await import("./auth")
const trips = await import("./trips")
const { visibleTo } = await import("./photos")

const owner = { id: "owner", owner: true }
const mika = { id: "u-mika", owner: false }
const noa = { id: "u-noa", owner: false }
for (const [id, name] of [
  ["u-mika", "Mika"],
  ["u-noa", "Noa"],
])
  db()
    .prepare("insert into users (id, name, seen_at) values (?, ?, ?)")
    .run(id, name, Date.now())

trips.saveTrip({
  id: "tokyo",
  title: "東京",
  country: "jp",
  start_date: "2027-01-04",
  end_date: "2027-01-11",
})
trips.saveTrip({
  id: "osaka",
  title: "大阪",
  country: "jp",
  start_date: "2027-02-01",
  end_date: "2027-02-03",
})

test("a trip shows to the owner and its members only", () => {
  trips.setMembers("tokyo", ["u-mika"])
  expect(canSee(owner, "osaka")).toBe(true)
  expect(canSee(mika, "tokyo")).toBe(true)
  expect(canSee(mika, "osaka")).toBe(false)
  expect(canSee(noa, "tokyo")).toBe(false)
  expect(trips.listTrips(mika).map((t) => t.id)).toEqual(["tokyo"])
  expect(trips.listTrips(noa)).toEqual([])
  expect(trips.listTrips(owner).length).toBe(2)
})

test("members carry names, the owner first, as plain objects a page can pass on", () => {
  const members = trips.getTrip("tokyo")!.members
  expect(
    members.every((m) => Object.getPrototypeOf(m) === Object.prototype)
  ).toBe(true)
  expect(members).toEqual([
    { id: "owner", name: "owner" },
    { id: "u-mika", name: "Mika" },
  ])
})

test("a place names who goes; unknown ids are refused", () => {
  const [flight] = trips.addPlaces("tokyo", [
    { name: "CI 108", lat: 35.77, lng: 140.38, attendees: ["owner", "u-mika"] },
  ])
  expect(flight.attendees).toEqual([
    { id: "owner", name: "owner" },
    { id: "u-mika", name: "Mika" },
  ])
  expect(() =>
    trips.updatePlace({ id: flight.id, attendees: ["nobody"] })
  ).toThrow(trips.InputError)
  expect(trips.updatePlace({ id: flight.id, attendees: [] }).attendees).toEqual(
    []
  )
  // A change to another field keeps the list.
  trips.updatePlace({ id: flight.id, attendees: ["u-mika"] })
  expect(
    trips.updatePlace({ id: flight.id, note: "x" }).attendees.map((p) => p.id)
  ).toEqual(["u-mika"])
})

test("a photo shows only to people who may see a trip that lists it", () => {
  const url = "https://example.com/osaka.jpg"
  trips.addPlaces("osaka", [
    {
      name: "大阪城",
      day: "2027-02-01",
      lat: 34.68,
      lng: 135.52,
      photos: [url],
    },
  ])
  expect(visibleTo(url, owner)).toBe(true)
  expect(visibleTo(url, mika)).toBe(false)
  trips.setMembers("osaka", ["u-mika"])
  expect(visibleTo(url, mika)).toBe(true)
  trips.setMembers("osaka", [])
  expect(visibleTo(url, mika)).toBe(false)
})

test("set_trip_members needs the list; an empty one clears it", () => {
  expect(() => trips.setMembers("tokyo", undefined)).toThrow(trips.InputError)
  expect(canSee(mika, "tokyo")).toBe(true)
})

test("renaming a trip keeps its members", () => {
  trips.saveTrip({ id: "tokyo", new_id: "tokyo-2027" })
  expect(canSee(mika, "tokyo-2027")).toBe(true)
  expect(canSee(mika, "tokyo")).toBe(false)
})

test("deleting a trip drops its members", () => {
  trips.deleteTrip("tokyo-2027")
  expect(db().prepare("select count(*) as n from trip_members").get()).toEqual({
    n: 0,
  })
})

test("deleting a person takes what is theirs alone and their name off shared places; never the owner", () => {
  db()
    .prepare(
      "insert into users (id, name, seen_at) values ('u-gone', 'Gone', 0)"
    )
    .run()
  const gone = { id: "u-gone", owner: false }
  trips.saveTrip({
    id: "kyoto",
    title: "京都",
    country: "jp",
    start_date: "2027-03-01",
    end_date: "2027-03-02",
  })
  trips.setMembers("kyoto", ["u-gone", "u-noa"])
  const [savedByThem] = trips.addPlaces(
    null,
    [{ name: "喫茶", lat: 35.0, lng: 135.7, country: "jp" }],
    gone
  )
  const [theirsAlone] = trips.addPlaces("kyoto", [
    {
      name: "茶室",
      day: "2027-03-01",
      lat: 35.0,
      lng: 135.7,
      attendees: ["u-gone"],
    },
  ])
  const [together] = trips.addPlaces("kyoto", [
    {
      name: "嵐山",
      day: "2027-03-01",
      lat: 35.0,
      lng: 135.6,
      attendees: ["u-gone", "u-noa"],
    },
  ])
  const [everyone] = trips.addPlaces("kyoto", [
    { name: "清水寺", day: "2027-03-02", lat: 35.0, lng: 135.78 },
  ])
  db()
    .prepare(
      "insert into shares (id, user_id, url, text, status, created_at, updated_at) values ('s-gone', 'u-gone', '', 'x', 'done', 0, 0)"
    )
    .run()
  db()
    .prepare(
      "insert into app_logins (token_hash, sid, user_id, created_at, expires_at) values ('h-gone', 's', 'u-gone', 0, 9999999999999)"
    )
    .run()

  // The owner's own saved place that names only them (a planned place moved back to saved).
  const [ownersSaved] = trips.addPlaces(
    null,
    [
      {
        name: "書店",
        lat: 35.0,
        lng: 135.7,
        country: "jp",
        attendees: ["u-gone"],
      },
    ],
    owner
  )
  const [noasSaved] = trips.addPlaces(
    null,
    [{ name: "Noa's", lat: 35.0, lng: 135.7, country: "jp" }],
    noa
  )
  db()
    .prepare(
      "insert into logins (token_hash, sid, user_id, created_at, expires_at) values ('w-gone', 's', 'u-gone', 0, 9999999999999)"
    )
    .run()
  db()
    .prepare(
      "insert into apple_ids (sub, user_id, created_at) values ('sub-gone', 'u-gone', 0)"
    )
    .run()

  trips.deletePerson("u-gone")

  const ids = (
    db().prepare("select id from places").all() as { id: string }[]
  ).map((r) => r.id)
  expect(ids).not.toContain(savedByThem.id)
  expect(ids).not.toContain(theirsAlone.id)
  expect(ids).toContain(everyone.id)
  const kept = db()
    .prepare("select attendees from places where id = ?")
    .get(together.id) as { attendees: string }
  expect(JSON.parse(kept.attendees)).toEqual(["u-noa"])
  expect(ids).toContain(ownersSaved.id)
  expect(ids).toContain(noasSaved.id)
  expect(
    db()
      .prepare(
        "select 1 from trip_members where trip_id = 'kyoto' and user_id = 'u-noa'"
      )
      .get()
  ).toBeDefined()
  for (const table of [
    "shares",
    "trip_members",
    "app_logins",
    "logins",
    "apple_ids",
  ])
    expect(
      db()
        .prepare(`select count(*) as n from ${table} where user_id = 'u-gone'`)
        .get()
    ).toEqual({ n: 0 })
  expect(
    db().prepare("select 1 from users where id = 'u-gone'").get()
  ).toBeUndefined()
  expect(() => trips.deletePerson("owner")).toThrow("owner")
})
