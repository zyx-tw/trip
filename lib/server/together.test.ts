import { expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database for this file, set before anything reads the config.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-together-"))
const { db } = await import("./db")
const trips = await import("./trips")
const { visibleTo } = await import("./photos")

const owner = { id: "owner", owner: true }
const mika = { id: "u-ren", owner: false }
const noa = { id: "u-sora", owner: false }
for (const [id, name] of [
  ["u-ren", "Ren"],
  ["u-sora", "Sora"],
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
trips.setMembers("tokyo", ["u-ren"])

const save = (who: typeof owner, place: Record<string, unknown>) =>
  trips.addPlaces(null, [{ country: "jp", ...place }], who)[0]

test("each person sees the shared plan and their own places, the agent sees all", () => {
  trips.addPlaces("tokyo", [
    { name: "成田空港", lat: 35.77, lng: 140.38, day: "2027-01-04" },
    {
      name: "Mika のカフェ",
      lat: 35.69,
      lng: 139.7,
      day: "2027-01-05",
      attendees: ["u-ren"],
    },
    {
      name: "Loki の店",
      lat: 35.7,
      lng: 139.71,
      day: "2027-01-05",
      attendees: ["owner"],
    },
  ])
  const planned = (who: typeof owner, everything = false) =>
    trips
      .getTrip("tokyo", who, { everything })!
      .places.filter((p) => p.tripId)
      .map((p) => p.name)
  expect(planned(mika)).toEqual(["成田空港", "Mika のカフェ"])
  expect(planned(owner)).toEqual(["成田空港", "Loki の店"])
  expect(planned(owner, true)).toEqual([
    "成田空港",
    "Mika のカフェ",
    "Loki の店",
  ])
})

test("the same place saved by 2 people shows once, with both, and each sees their own copy", () => {
  const mine = save(owner, {
    name: "ひみつ堂",
    lat: 35.7262,
    lng: 139.7672,
    google_place_id: "g-himitsu",
  })
  const hers = save(mika, {
    name: "Himitsudo",
    lat: 35.7263,
    lng: 139.7671,
    google_place_id: "g-himitsu",
  })
  const saved = (who: typeof owner) =>
    trips.getTrip("tokyo", who)!.places.filter((p) => !p.tripId)
  const seen = saved(mika).filter((p) => p.googlePlaceId === "g-himitsu")
  expect(seen.length).toBe(1)
  expect(seen[0].id).toBe(hers.id)
  expect(seen[0].savers).toEqual([
    { id: "owner", name: "owner" },
    { id: "u-ren", name: "Ren" },
  ])
  expect(saved(owner).find((p) => p.googlePlaceId === "g-himitsu")!.id).toBe(
    mine.id
  )
})

test("the same name close by matches; a station beside a shop does not", () => {
  save(owner, { name: "トミーズ 大丸須磨店", lat: 34.678, lng: 135.0948 })
  save(mika, { name: "トミーズ　大丸須磨店", lat: 34.6782, lng: 135.0949 })
  save(mika, { name: "名谷駅", lat: 34.6786, lng: 135.0946 })
  const names = trips
    .getTrip("tokyo", mika)!
    .places.filter((p) => !p.tripId && p.lat < 35)
    .map((p) => [p.name, p.savers!.length])
  expect(names).toEqual([
    ["トミーズ　大丸須磨店", 2],
    ["名谷駅", 1],
  ])
})

test("someone not on the trip neither shows their saved places nor sees the trip's", () => {
  save(noa, {
    name: "Noa の秘密",
    lat: 35.68,
    lng: 139.76,
    photos: ["https://example.com/noa.jpg"],
  })
  save(mika, {
    name: "Mika の写真",
    lat: 35.66,
    lng: 139.7,
    photos: ["https://example.com/mika.jpg"],
  })
  expect(
    trips.getTrip("tokyo", mika)!.places.some((p) => p.name === "Noa の秘密")
  ).toBe(false)
  expect(visibleTo("https://example.com/mika.jpg", owner)).toBe(true)
  expect(visibleTo("https://example.com/mika.jpg", noa)).toBe(false)
  expect(visibleTo("https://example.com/noa.jpg", mika)).toBe(false)
})

test("a person plans a saved place for themselves, and changes or drops only their own", () => {
  const ren = { id: "u-ren", owner: false }
  const sora = { id: "u-sora", owner: false }
  const shared = trips
    .getTrip("tokyo", ren)!
    .places.find((p) => p.googlePlaceId === "g-himitsu")!
  const planned = trips.planSaved(
    "tokyo",
    { place: shared.id, day: "2027-01-06", time: "15:00" },
    ren
  )
  expect(planned).toMatchObject({
    tripId: "tokyo",
    day: "2027-01-06",
    time: "15:00",
    attendees: [{ id: "u-ren", name: "Ren" }],
  })
  // Still saved, for everyone.
  expect(
    trips
      .getTrip("tokyo", owner)!
      .places.some((p) => !p.tripId && p.googlePlaceId === "g-himitsu")
  ).toBe(true)
  // Only Ren sees it planned.
  expect(
    trips.getTrip("tokyo", owner)!.places.some((p) => p.id === planned.id)
  ).toBe(false)

  expect(
    trips.changeMine(
      "tokyo",
      planned.id,
      { day: "2027-01-07", time: null },
      ren
    )
  ).toMatchObject({ day: "2027-01-07", time: null })
  expect(() =>
    trips.changeMine("tokyo", planned.id, { day: "2027-01-08" }, owner)
  ).toThrow("of yours")
  const airport = trips
    .getTrip("tokyo", ren)!
    .places.find((p) => p.name === "成田空港")!
  expect(() =>
    trips.changeMine("tokyo", airport.id, { day: "2027-01-08" }, ren)
  ).toThrow("of yours")
  expect(() => trips.dropMine("tokyo", airport.id, ren)).toThrow("of yours")
  expect(() =>
    trips.planSaved("tokyo", { place: shared.id, day: "2027-01-06" }, sora)
  ).toThrow("no trip")
  expect(trips.dropMine("tokyo", planned.id, ren)).toEqual({
    deleted: [planned.id],
  })
})

test("saving a co-traveler's place keeps one place with both; unsaving takes only one's own", () => {
  const ren = { id: "u-ren", owner: false }
  const theirs = save(owner, {
    name: "CIBI",
    lat: 35.7246,
    lng: 139.7636,
    google_place_id: "g-cibi",
  })
  const seen = trips
    .getTrip("tokyo", ren)!
    .places.find((p) => p.googlePlaceId === "g-cibi")!
  expect(seen.id).toBe(theirs.id)
  const kept = trips.saveToo("tokyo", seen.id, ren)
  expect(kept.id).not.toBe(theirs.id)
  expect(kept.savers!.map((s) => s.id)).toEqual(["owner", "u-ren"])
  expect(trips.saveToo("tokyo", kept.id, ren).id).toBe(kept.id)
  // A retry with the id the app saw first gives the same place, not an error or a second copy.
  expect(trips.saveToo("tokyo", theirs.id, ren).id).toBe(kept.id)
  expect(() => trips.unsave(theirs.id, ren)).toThrow("of yours")
  const airport = trips
    .getTrip("tokyo", ren)!
    .places.find((p) => p.name === "成田空港")!
  expect(() => trips.unsave(airport.id, ren)).toThrow("of yours")
  trips.unsave(kept.id, ren)
  expect(
    trips
      .getTrip("tokyo", ren)!
      .places.find((p) => p.googlePlaceId === "g-cibi")!
      .savers!.map((s) => s.id)
  ).toEqual(["owner"])
})

test("2 branches of a chain with the same name stay 2 places", () => {
  save(owner, {
    name: "一蘭 新宿店",
    lat: 35.6905,
    lng: 139.7003,
    google_place_id: "g-ichiran-a",
  })
  save(owner, {
    name: "一蘭 新宿店",
    lat: 35.6915,
    lng: 139.7013,
    google_place_id: "g-ichiran-b",
  })
  expect(
    trips
      .getTrip("tokyo", owner)!
      .places.filter((p) => p.name === "一蘭 新宿店").length
  ).toBe(2)
})

test("a photo shows only where the trip shows its place", () => {
  const ren = { id: "u-ren", owner: false }
  const sora = { id: "u-sora", owner: false }
  trips.setMembers("tokyo", ["u-ren", "u-sora"])
  trips.addPlaces("tokyo", [
    {
      name: "Ren だけ",
      lat: 35.69,
      lng: 139.7,
      day: "2027-01-05",
      attendees: ["u-ren"],
      photos: ["https://example.com/ren-own.jpg"],
    },
  ])
  save(ren, {
    name: "Ren 台北",
    lat: 25.03,
    lng: 121.53,
    country: "tw",
    photos: ["https://example.com/ren-tw.jpg"],
  })
  expect(visibleTo("https://example.com/ren-own.jpg", ren)).toBe(true)
  expect(visibleTo("https://example.com/ren-own.jpg", sora)).toBe(false)
  expect(visibleTo("https://example.com/ren-tw.jpg", ren)).toBe(true)
  expect(visibleTo("https://example.com/ren-tw.jpg", sora)).toBe(false)
  expect(visibleTo("https://example.com/ren-tw.jpg", owner)).toBe(false)
  trips.setMembers("tokyo", ["u-ren"])
})

test("a stay keeps its nights when its person moves it", () => {
  const ren = { id: "u-ren", owner: false }
  const [stay] = trips.addPlaces("tokyo", [
    {
      name: "Ren の宿",
      category: "hotel",
      lat: 35.69,
      lng: 139.7,
      day: "2027-01-05",
      until: "2027-01-07",
      attendees: ["u-ren"],
    },
  ])
  expect(
    trips.changeMine("tokyo", stay.id, { day: "2027-01-06" }, ren)
  ).toMatchObject({ day: "2027-01-06", until: "2027-01-08" })
  expect(() =>
    trips.changeMine("tokyo", stay.id, { day: "2027-01-10" }, ren)
  ).toThrow()
  trips.dropMine("tokyo", stay.id, ren)
})

test("a place saved with a Google id, then an Apple id, then both, is one place", () => {
  save(owner, {
    name: "Bear Pond",
    lat: 35.6611,
    lng: 139.6676,
    google_place_id: "g-bear",
  })
  save(
    { id: "u-ren", owner: false },
    {
      name: "ベアポンド",
      lat: 35.6612,
      lng: 139.6677,
      apple_place_id: "a-bear",
    }
  )
  save(owner, {
    name: "Bear Pond Espresso",
    lat: 35.6611,
    lng: 139.6676,
    google_place_id: "g-bear",
    apple_place_id: "a-bear",
  })
  const bear = trips
    .getTrip("tokyo", owner)!
    .places.filter(
      (p) => p.googlePlaceId === "g-bear" || p.applePlaceId === "a-bear"
    )
  expect(bear.length).toBe(1)
  expect(bear[0].savers!.map((s) => s.id).sort()).toEqual(["owner", "u-ren"])
})

test("shortening a trip sends a place one person alone went to back to their saved places", () => {
  const ren = { id: "u-ren", owner: false }
  const [late] = trips.addPlaces("tokyo", [
    {
      name: "Ren 最後",
      lat: 35.7,
      lng: 139.7,
      day: "2027-01-11",
      attendees: ["u-ren"],
    },
  ])
  trips.saveTrip({
    id: "tokyo",
    title: "東京",
    country: "jp",
    start_date: "2027-01-04",
    end_date: "2027-01-10",
  })
  expect(trips.listSaved(ren).some((p) => p.id === late.id)).toBe(true)
  expect(trips.listSaved(owner).some((p) => p.id === late.id)).toBe(false)
})

test("changing only the time of a stay that runs past a shortened trip still works", () => {
  const ren = { id: "u-ren", owner: false }
  const [stay] = trips.addPlaces("tokyo", [
    {
      name: "Ren の長い宿",
      category: "hotel",
      lat: 35.69,
      lng: 139.7,
      day: "2027-01-08",
      until: "2027-01-10",
      attendees: ["u-ren"],
    },
  ])
  trips.saveTrip({
    id: "tokyo",
    title: "東京",
    country: "jp",
    start_date: "2027-01-04",
    end_date: "2027-01-09",
  })
  expect(
    trips.changeMine("tokyo", stay.id, { time: "15:00" }, ren)
  ).toMatchObject({ day: "2027-01-08", until: "2027-01-10", time: "15:00" })
  trips.dropMine("tokyo", stay.id, ren)
})

test("a position must be a whole number, and an odd place id answers as missing", () => {
  const ren = { id: "u-ren", owner: false }
  const shared = trips
    .getTrip("tokyo", ren)!
    .places.find((p) => p.googlePlaceId === "g-himitsu")!
  const planned = trips.planSaved(
    "tokyo",
    { place: shared.id, day: "2027-01-06" },
    ren
  )
  expect(() =>
    trips.changeMine("tokyo", planned.id, { position: 1e309 }, ren)
  ).toThrow("whole number")
  expect(() => trips.saveToo("tokyo", { toString: 1 }, ren)).toThrow(
    "no saved place"
  )
  trips.dropMine("tokyo", planned.id, ren)
})
