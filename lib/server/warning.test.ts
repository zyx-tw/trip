import { expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

// A fresh database for this file, set before anything reads the config.
process.env.TRIP_DATA = mkdtempSync(join(tmpdir(), "trip-warning-"))
const trips = await import("./trips")

const save = (place: Record<string, unknown>) =>
  trips.addPlaces(null, [
    { country: "jp", lat: 35.66, lng: 139.7, ...place },
  ])[0]

test("a place carries one line of warning, which update_place sets, keeps and clears", () => {
  const p = save({
    name: "焼肉 太郎",
    category: "yakiniku",
    warning: "Google 3.2（800 則）：多則說肉不新鮮",
  })
  expect(p.category).toBe("yakiniku")
  expect(p.emoji).toBe("🥩")
  expect(p.warning).toBe("Google 3.2（800 則）：多則說肉不新鮮")
  expect(trips.updatePlace({ id: p.id, note: "x" }).warning).toBe(
    "Google 3.2（800 則）：多則說肉不新鮮"
  )
  expect(trips.updatePlace({ id: p.id, warning: "" }).warning).toBe("")
  expect(save({ name: "店" }).warning).toBe("")
})

test("a warning is one short line", () => {
  const p = save({ name: "店 2" })
  expect(() => trips.updatePlace({ id: p.id, warning: "a\nb" })).toThrow(
    "one line"
  )
  expect(() =>
    trips.updatePlace({ id: p.id, warning: "x".repeat(201) })
  ).toThrow("200")
})

test("a saved place put on a day keeps its warning", () => {
  trips.saveTrip({
    id: "tokyo",
    title: "東京",
    country: "jp",
    start_date: "2027-01-04",
    end_date: "2027-01-11",
  })
  const p = save({ name: "店 3", warning: "已搬家" })
  expect(
    trips.updatePlace({ id: p.id, trip: "tokyo", day: "2027-01-05" }).warning
  ).toBe("已搬家")
})
