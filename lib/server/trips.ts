import { createHash, randomBytes } from "node:crypto"
import { placeEmoji } from "../emoji"
import { COUNTRIES } from "../countries"
import {
  CATEGORIES,
  type Category,
  type Person,
  type Place,
  type Trip,
  type TripWithPlaces,
} from "../types"
import type { Viewer } from "./auth"
import { db } from "./db"
import { emit, saved } from "./events"
import { meters, tripLegs } from "./routing"

/** A mistake in the caller's input. The message says what to fix. */
export class InputError extends Error {}

type Row = Record<string, unknown>

const DATE = /^\d{4}-\d{2}-\d{2}$/
/**
 * Tells open pages the trip changed, and works out its walks and rides in the
 * background, so the page finds them cached instead of waiting on the routers.
 */
function changed(tripId: string | null, savedBy: string | null = null) {
  if (!tripId) {
    const who = savedBy ?? OWNER_VIEWER.id
    emit(saved(who))
    // Saved places show on the trips of everyone the person travels with.
    for (const trip of tripsOf(who)) emit(trip)
    return
  }
  emit(tripId)
  setTimeout(() => {
    // Each person sees the shared plan and their own, so each has their own walks and rides.
    for (const person of members(tripId)) {
      const trip = getTrip(tripId, {
        id: person.id,
        owner: person.id === OWNER_VIEWER.id,
      })
      if (trip) tripLegs(trip).catch(() => {})
    }
  }, 0)
}

/** The trips a person is on: every trip for the owner, else those they are a member of. */
export function tripsOf(userId: string): string[] {
  const rows =
    userId === OWNER_VIEWER.id
      ? db().prepare("select id from trips").all()
      : db()
          .prepare("select trip_id as id from trip_members where user_id = ?")
          .all(userId)
  return rows.map((r) => String(r.id))
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,47}$/

const toTrip = (r: Row): Trip => ({
  id: String(r.id),
  title: String(r.title),
  country: String(r.country),
  startDate: String(r.start_date),
  endDate: String(r.end_date),
  note: String(r.note),
  area: String(r.area ?? ""),
  areaBox: r.area_box
    ? (JSON.parse(String(r.area_box)) as Trip["areaBox"])
    : null,
})

/** The country of a trip, or undefined while it does not exist. */
export function tripCountry(id: unknown): string | undefined {
  const row = db()
    .prepare("select country from trips where id = ?")
    .get(String(id)) as { country: string } | undefined
  return row?.country
}

/** An area box as the MCP layer looked it up: 4 finite numbers, south below north, west of east (no box crosses 180°). */
function box(value: unknown): Trip["areaBox"] {
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    !value.every((n) => typeof n === "number" && Number.isFinite(n))
  )
    throw new InputError("area_box must be [south, west, north, east]")
  const [s, w, n, e] = value as number[]
  if (
    s > n ||
    w > e ||
    Math.abs(s) > 90 ||
    Math.abs(n) > 90 ||
    Math.abs(w) > 180 ||
    Math.abs(e) > 180
  )
    throw new InputError("area_box must be [south, west, north, east]")
  return [s, w, n, e]
}

/** Everyone who signed in here, by id: the names to show for attendees and members. */
const names = () =>
  new Map(
    (
      db().prepare("select id, name from users").all() as {
        id: string
        name: string
      }[]
    ).map((u) => [u.id, u.name])
  )

const toPlace = (r: Row, people = names()): Place => {
  const place = toPlaceRow(r, people)
  return { ...place, emoji: placeEmoji(place) }
}

const toPlaceRow = (
  r: Row,
  people: Map<string, string>
): Omit<Place, "emoji"> => ({
  id: String(r.id),
  tripId: r.trip_id == null ? null : String(r.trip_id),
  country: String(r.country),
  day: r.day == null ? null : String(r.day),
  position: Number(r.position),
  time: r.time == null ? null : String(r.time),
  until: r.until == null ? null : String(r.until),
  name: String(r.name),
  nameZh: String(r.name_zh),
  category: String(r.category) as Category,
  lat: Number(r.lat),
  lng: Number(r.lng),
  address: String(r.address),
  note: String(r.note),
  url: String(r.url),
  googlePlaceId: String(r.google_place_id),
  applePlaceId: String(r.apple_place_id),
  warning: String(r.warning ?? ""),
  photos: JSON.parse(String(r.photos)) as string[],
  pages: JSON.parse(String(r.pages)) as Place["pages"],
  attendees: (JSON.parse(String(r.attendees)) as string[]).map((id) => ({
    id,
    name: people.get(id) ?? id,
  })),
})

/** Who goes to a place, as user ids that have signed in here; an empty list means everyone. */
function attendees(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 50)
    throw new InputError(`${field} must be a list of at most 50 user ids`)
  const known = names()
  for (const v of value) {
    if (typeof v !== "string" || !known.has(v))
      throw new InputError(
        `${field} holds "${v}", not a user id; list_people shows them`
      )
  }
  return JSON.stringify([...new Set(value as string[])])
}

/** Up to 6 https picture addresses, stored as JSON. */
function photos(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 6)
    throw new InputError(`${field} must be a list of at most 6 addresses`)
  for (const v of value) {
    if (typeof v !== "string" || v.length > 1000 || !v.startsWith("https://"))
      throw new InputError(`${field} must hold https addresses`)
  }
  return JSON.stringify(value)
}

/** Up to 6 labelled pages, stored as JSON. */
function pages(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.length > 6)
    throw new InputError(`${field} must be a list of at most 6 pages`)
  const out = value.map((v, i) => {
    const label = text(v?.label, `${field}[${i}].label`, 20)
    const url = text(v?.url, `${field}[${i}].url`, 1000)
    // A link only opens a page, so an http-only shop site is allowed here, unlike photos.
    if (!label || !/^https?:\/\//.test(url ?? ""))
      throw new InputError(
        `${field}[${i}] needs a label and an http or https url`
      )
    return { label, url }
  })
  return JSON.stringify(out)
}

/** One line on why a place may disappoint, with its source; '' clears it. */
function warning(value: unknown, field: string): string | undefined {
  const line = text(value, field, 200)
  if (line !== undefined && /[\r\n]/.test(line))
    throw new InputError(`${field} must be one line`)
  return line
}

function text(value: unknown, field: string, max = 500): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== "string")
    throw new InputError(`${field} must be a string`)
  const v = value.trim()
  if (v.length > max)
    throw new InputError(`${field} is longer than ${max} characters`)
  return v
}

function date(value: unknown, field: string): string | undefined {
  const v = text(value, field, 10)
  if (v === undefined) return undefined
  if (!DATE.test(v) || Number.isNaN(Date.parse(v)))
    throw new InputError(`${field} must be a date as YYYY-MM-DD`)
  return v
}

function coord(
  value: unknown,
  field: string,
  limit: number
): number | undefined {
  if (value === undefined) return undefined
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    Math.abs(value) > limit
  )
    throw new InputError(
      `${field} must be a number between -${limit} and ${limit}`
    )
  return value
}

function category(value: unknown): Category | undefined {
  if (value === undefined) return undefined
  if (!CATEGORIES.includes(value as Category))
    throw new InputError(`category must be one of ${CATEGORIES.join(", ")}`)
  return value as Category
}

function clock(value: unknown, field: string): string | null | undefined {
  if (value === null) return null
  const v = text(value, field, 5)
  if (v === undefined || v === "") return v === "" ? null : undefined
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
    throw new InputError(`${field} must be a time as HH:MM`)
  return v
}

const newId = () => randomBytes(6).toString("base64url")

/** The trips this viewer may see, newest first. */
export function listTrips(who: Viewer): Trip[] {
  const rows = who.owner
    ? db().prepare("select * from trips order by start_date desc").all()
    : db()
        .prepare(
          "select trips.* from trips join trip_members on trip_members.trip_id = trips.id where trip_members.user_id = ? order by start_date desc"
        )
        .all(who.id)
  return rows.map(toTrip)
}

// Plain objects: rows from node:sqlite have no prototype, which pages cannot pass to the browser.
const toPerson = (r: Row): Person => ({
  id: String(r.id),
  name: String(r.name),
})

/** Everyone who has signed in here, the owner first. */
export function listPeople(): (Person & { via: "auth.zyx.tw" | "apple" })[] {
  return (
    db()
      .prepare("select id, name from users order by id != 'owner', seen_at")
      .all()
      // By id: an Apple sign-up keeps its apple- id after its Apple ID is unlinked.
      .map((r) => ({
        ...toPerson(r),
        via: String(r.id).startsWith("apple-")
          ? ("apple" as const)
          : ("auth.zyx.tw" as const),
      }))
  )
}

/** Sets who besides the owner may see a trip: user ids from list_people. */
export function setMembers(tripId: unknown, people: unknown): Person[] {
  const trip = requireTrip(tripId)
  // Missing is a mistake; an empty list is how to clear the members.
  if (people === undefined)
    throw new InputError("people is required; [] keeps the trip to the owner")
  const ids = JSON.parse(attendees(people, "people") ?? "[]") as string[]
  const d = db()
  d.exec("begin")
  try {
    d.prepare("delete from trip_members where trip_id = ?").run(trip.id)
    for (const id of ids)
      if (id !== "owner")
        d.prepare(
          "insert into trip_members (trip_id, user_id) values (?, ?)"
        ).run(trip.id, id)
    d.exec("commit")
  } catch (error) {
    d.exec("rollback")
    throw error
  }
  changed(trip.id)
  return members(trip.id)
}

/** The trip's people: the owner, then its members. */
function members(tripId: string): Person[] {
  return db()
    .prepare(
      "select id, name from users where id = 'owner' or id in (select user_id from trip_members where trip_id = ?) order by id != 'owner', seen_at"
    )
    .all(tripId)
    .map(toPerson)
}

/**
 * The trip as one person sees it: the shared plan (places for everyone) and the places they go to
 * themselves, then what everyone on the trip saved in its country, the same place saved by several
 * people shown once with all of them. `everything` keeps every planned place, for the owner's agent.
 */
export function getTrip(
  id: string,
  who: Viewer = OWNER_VIEWER,
  { everything = false }: { everything?: boolean } = {}
): TripWithPlaces | null {
  const row = db().prepare("select * from trips where id = ?").get(id)
  if (!row) return null
  const trip = toTrip(row)
  const people = names()
  const planned = db()
    .prepare(
      "select * from places where trip_id = ? order by day, position, created_at"
    )
    .all(id)
    .map((r) => toPlace(r, people))
    .filter(
      (p) =>
        everything ||
        p.attendees.length === 0 ||
        p.attendees.some((a) => a.id === who.id)
    )
  const team = members(id)
  // The viewer's own saved places too, also while they are not (or no longer) on the trip.
  const ids = [...new Set([...team.map((m) => m.id), who.id])]
  const among = ids.map(() => "?").join(", ")
  const [s, w, n, e] = trip.areaBox ?? [0, 0, 0, 0]
  const rows = (
    trip.areaBox
      ? db()
          .prepare(
            `select *, rowid as seq from places where trip_id is null and user_id in (${among}) and lat between ? and ? and lng between ? and ? and (user_id = ? or country = ?) order by position, created_at, rowid`
          )
          .all(...ids, s, n, w, e, who.id, trip.country)
      : db()
          .prepare(
            `select *, rowid as seq from places where trip_id is null and user_id in (${among}) and country = ? order by position, created_at, rowid`
          )
          .all(...ids, trip.country)
  ) as Row[]
  // The agent edits rows: it gets the viewer's own saved rows one by one, as before grouping.
  const saved = everything
    ? rows
        .filter((r) => String(r.user_id) === who.id)
        .map((r) => toPlace(r, people))
    : together(rows, who, people)
  return { ...trip, members: team, places: [...planned, ...saved], you: who.id }
}

/** A name as it compares: width, case and spaces do not count. */
const plain = (name: string) =>
  name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・·\-‐－]/g, "")

/**
 * The same place, saved by 2 people: the same Google or Apple business, or the same name close by.
 * Distance alone is no match: a shop and the station beside it are tens of meters apart.
 */
export function samePlace(a: Place, b: Place) {
  if (a.googlePlaceId && a.googlePlaceId === b.googlePlaceId) return true
  if (a.applePlaceId && a.applePlaceId === b.applePlaceId) return true
  // 2 branches of a chain share a name: different business ids are different places.
  if (a.googlePlaceId && b.googlePlaceId) return false
  if (a.applePlaceId && b.applePlaceId) return false
  if (meters(a, b) > 300) return false
  // A name of punctuation only says nothing: it matches no other.
  const names = (p: Place) =>
    [p.name, p.nameZh].map((x) => plain(x ?? "")).filter(Boolean)
  return names(a).some((x) => names(b).includes(x))
}

/**
 * Saved rows, one per person, grouped into places: each shows the viewer's own row when they saved
 * it, else the first one saved, and lists who saved it in the order they did.
 */
function together(
  rows: Row[],
  who: Viewer,
  people: Map<string, string>
): Place[] {
  // When they saved it: the time, then the row's order for 2 saves in the same millisecond.
  const groups: { places: Place[]; users: string[]; at: [number, number][] }[] =
    []
  for (const row of rows) {
    const place = toPlace(row, people)
    const user = String(row.user_id)
    // A row may match several groups (one by Google id, one by Apple id): they are one place.
    const matched = groups.filter((g) =>
      g.places.some((p) => samePlace(p, place))
    )
    const group = {
      places: [place],
      users: [user],
      at: [[Number(row.created_at), Number(row.seq)]] as [number, number][],
    }
    // The joined place keeps the spot of the first group it joins, so the list keeps its order.
    const at = matched.length ? groups.indexOf(matched[0]) : groups.length
    for (const g of matched) {
      group.places.unshift(...g.places)
      group.users.unshift(...g.users)
      group.at.unshift(...g.at)
      groups.splice(groups.indexOf(g), 1)
    }
    groups.splice(at, 0, group)
  }
  return groups.map((g) => {
    const order = g.at
      .map((_, i) => i)
      .sort((x, y) => g.at[x][0] - g.at[y][0] || g.at[x][1] - g.at[y][1])
    const mine = g.users.indexOf(who.id)
    const shown = g.places[mine >= 0 ? mine : order[0]]
    const savers = [...new Set(order.map((i) => g.users[i]))].map((id) => ({
      id,
      name: people.get(id) ?? id,
    }))
    return { ...shown, savers }
  })
}

export const OWNER_VIEWER: Viewer = { id: "owner", owner: true }

/** A person's saved places anywhere, nearest first when a point is given, else newest first. */
export function listSaved(
  who: Viewer,
  near?: { lat: number; lng: number }
): Place[] {
  const people = names()
  const places = db()
    .prepare(
      "select * from places where trip_id is null and user_id = ? order by created_at desc"
    )
    .all(who.id)
    .map((r) => toPlace(r, people))
  if (!near) return places
  const away = (p: Place) => meters(near, p)
  return places.sort((a, b) => away(a) - away(b))
}

function requireTrip(id: unknown): Trip {
  if (typeof id !== "string") throw new InputError("trip is required")
  const row = db().prepare("select * from trips where id = ?").get(id)
  if (!row) throw new InputError(`no trip "${id}"; list_trips shows the ids`)
  return toTrip(row)
}

/** Creates the trip when the id is new, else changes the fields given. */
export function saveTrip(input: Row): Trip {
  const id = text(input.id, "id", 48)
  if (!id || !SLUG.test(id))
    throw new InputError(
      "id must be 2 to 48 lower-case letters, digits or dashes, for example 2027-tokyo"
    )
  const existing = db().prepare("select * from trips where id = ?").get(id)
  // A rename that would fail is refused before anything else is written.
  const newId = text(input.new_id, "new_id", 48)
  if (newId !== undefined && newId !== id) checkNewId(newId)
  const title = text(input.title, "title", 80)
  const country = text(input.country, "country", 2)?.toLowerCase()
  if (country !== undefined && !(country in COUNTRIES))
    throw new InputError(
      `country must be one of ${Object.keys(COUNTRIES).join(", ")}`
    )
  const startDate = date(input.start_date, "start_date")
  const endDate = date(input.end_date, "end_date")
  const note = text(input.note, "note", 2000)
  const area = text(input.area, "area", 100)
  // The box comes with the name: the MCP layer looks it up on the map first.
  const areaBox = area ? box(input.area_box) : area === "" ? null : undefined
  const now = Date.now()
  if (!existing) {
    if (!title || !country || (!startDate && !area))
      throw new InputError(
        "a new trip needs title, country, and start_date and end_date, or an area"
      )
    if (!startDate !== !endDate)
      throw new InputError(
        "give both start_date and end_date, or neither for an area trip"
      )
    if (startDate && area)
      throw new InputError("a trip has dates or an area, not both")
    if (endDate && startDate && endDate < startDate)
      throw new InputError("end_date is before start_date")
    db()
      .prepare(
        "insert into trips (id, title, country, start_date, end_date, note, area, area_box, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(
        id,
        title,
        country,
        startDate ?? "",
        endDate ?? "",
        note ?? "",
        area ?? "",
        areaBox ? JSON.stringify(areaBox) : null,
        now,
        now
      )
  } else {
    const t = toTrip(existing)
    if (
      country &&
      country !== t.country &&
      t.area &&
      area === undefined &&
      !(startDate || endDate)
    )
      throw new InputError(
        "this trip covers an area: give the area again with the new country, so its box is found there"
      )
    if ((startDate || endDate) && area)
      throw new InputError("a trip has dates or an area, not both")
    // Dates or an area, never both: giving one to a trip that has the other replaces it.
    const toArea = Boolean(area)
    const toDates = Boolean(startDate || endDate)
    const next = {
      title: title || t.title,
      country: country ?? t.country,
      startDate: toArea ? "" : (startDate ?? t.startDate),
      endDate: toArea ? "" : (endDate ?? t.endDate),
      note: note ?? t.note,
      area: toDates ? "" : (area ?? t.area),
      areaBox: toDates ? null : areaBox === undefined ? t.areaBox : areaBox,
    }
    if (!next.startDate !== !next.endDate)
      throw new InputError(
        "give both start_date and end_date, or neither for an area trip"
      )
    if (next.endDate < next.startDate)
      throw new InputError("end_date is before start_date")
    if (!next.startDate && !next.area)
      throw new InputError("a trip with no dates needs an area")
    const d = db()
    d.exec("begin")
    try {
      d.prepare(
        "update trips set title = ?, country = ?, start_date = ?, end_date = ?, note = ?, area = ?, area_box = ?, updated_at = ? where id = ?"
      ).run(
        next.title,
        next.country,
        next.startDate,
        next.endDate,
        next.note,
        next.area,
        next.areaBox ? JSON.stringify(next.areaBox) : null,
        now,
        id
      )
      // Places on days the trip no longer has go back to saved places, so none disappear: a place one
      // person alone went to goes back to theirs, any other to the owner's.
      const back = d
        .prepare(
          `update places set trip_id = null, day = null, until = null, updated_at = ?,
             user_id = case when json_array_length(attendees) = 1 then json_extract(attendees, '$[0]') else ? end
           where trip_id = ? and (day < ? or day > ?) returning user_id`
        )
        .all(now, OWNER_VIEWER.id, id, next.startDate, next.endDate)
      for (const user of new Set([
        OWNER_VIEWER.id,
        ...back.map((r) => String(r.user_id)),
      ]))
        emit(saved(user))
      d.exec("commit")
    } catch (error) {
      d.exec("rollback")
      throw error
    }
  }
  if (newId !== undefined && newId !== id) return renameTrip(id, newId)
  changed(id)
  return requireTrip(id)
}

/** Moves a trip and its places to a new id, which is also the page address. */
function checkNewId(newId: string) {
  if (!SLUG.test(newId))
    throw new InputError(
      "new_id must be 2 to 48 lower-case letters, digits or dashes, for example 2027-tokyo"
    )
  if (db().prepare("select 1 from trips where id = ?").get(newId))
    throw new InputError(`a trip ${newId} already exists`)
}

function renameTrip(id: string, newId: string): Trip {
  checkNewId(newId)
  const d = db()
  d.exec("begin")
  try {
    d.prepare(
      "insert into trips (id, title, country, start_date, end_date, note, area, area_box, created_at, updated_at) select ?, title, country, start_date, end_date, note, area, area_box, created_at, ? from trips where id = ?"
    ).run(newId, Date.now(), id)
    d.prepare("update places set trip_id = ? where trip_id = ?").run(newId, id)
    d.prepare("update trip_members set trip_id = ? where trip_id = ?").run(
      newId,
      id
    )
    d.prepare("delete from trips where id = ?").run(id)
    d.exec("commit")
  } catch (error) {
    d.exec("rollback")
    throw error
  }
  changed(id)
  changed(newId)
  return requireTrip(newId)
}

export function deleteTrip(id: unknown) {
  const trip = requireTrip(id)
  db().prepare("delete from trips where id = ?").run(trip.id)
  changed(trip.id)
  return { deleted: trip.id }
}

function checkDay(trip: Trip, day: string | null) {
  if (day && !trip.startDate)
    throw new InputError(
      `${trip.title} covers an area, not dates: save the place without a trip instead`
    )
  if (day && (day < trip.startDate || day > trip.endDate))
    throw new InputError(
      `day ${day} is outside the trip, ${trip.startDate} to ${trip.endDate}`
    )
}

/** A stay's check-out day: after its day and inside the trip, or null. */
function checkUntil(trip: Trip, day: string | null, until: string | null) {
  if (!until) return
  if (!day || until <= day)
    throw new InputError("until must come after the place's day")
  checkDay(trip, until)
}

/**
 * Adds places to a trip, each last on its day unless it names a position. A place with no day is
 * saved: it goes to the person's saved places, in the trip's country. With no trip (tripId null)
 * every place is saved and names its own country.
 */
export function addPlaces(
  tripId: unknown,
  items: unknown,
  who: Viewer = OWNER_VIEWER
): Place[] {
  const trip = tripId === null ? null : requireTrip(tripId)
  if (!Array.isArray(items) || items.length === 0 || items.length > 100)
    throw new InputError("places must be a list of 1 to 100 places")
  const d = db()
  const ids: string[] = []
  const now = Date.now()
  d.exec("begin")
  try {
    for (const [i, raw] of items.entries()) {
      const item = (raw ?? {}) as Row
      const at = `places[${i}]`
      const name = text(item.name, `${at}.name`, 200)
      const lat = coord(item.lat, `${at}.lat`, 90)
      const lng = coord(item.lng, `${at}.lng`, 180)
      if (!name || lat === undefined || lng === undefined)
        throw new InputError(`${at} needs name, lat and lng`)
      if (!trip && item.day != null)
        throw new InputError(
          `${at}.day needs trip; leave both out to save the place`
        )
      if (item.day == null && item.until != null)
        throw new InputError(`${at}.until needs day`)
      const day =
        !trip || item.day === null
          ? null
          : (date(item.day, `${at}.day`) ?? null)
      if (trip) checkDay(trip, day)
      const until = day ? (date(item.until, `${at}.until`) ?? null) : null
      if (trip) checkUntil(trip, day, until)
      const country = trip
        ? trip.country
        : text(item.country, `${at}.country`, 2)?.toLowerCase()
      if (!country || !/^[a-z]{2}$/.test(country))
        throw new InputError(
          `${at}.country must be a two-letter country code, for example jp`
        )
      const last = d
        .prepare(
          day
            ? "select max(position) as p from places where trip_id = ? and day = ?"
            : "select max(position) as p from places where trip_id is null and user_id = ? and ? is null"
        )
        .get(day ? trip!.id : who.id, day) as { p: number | null }
      const position =
        typeof item.position === "number"
          ? Math.trunc(item.position)
          : (last.p ?? -1) + 1
      const id = newId()
      d.prepare(
        "insert into places (id, trip_id, user_id, country, day, position, time, name, name_zh, category, lat, lng, address, note, url, google_place_id, apple_place_id, photos, pages, attendees, until, warning, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(
        id,
        day ? trip!.id : null,
        day ? null : who.id,
        country,
        day,
        position,
        clock(item.time, `${at}.time`) ?? null,
        name,
        text(item.name_zh, `${at}.name_zh`, 200) ?? "",
        category(item.category) ?? "other",
        lat,
        lng,
        text(item.address, `${at}.address`) ?? "",
        text(item.note, `${at}.note`, 2000) ?? "",
        text(item.url, `${at}.url`) ?? "",
        text(item.google_place_id, `${at}.google_place_id`, 300) ?? "",
        text(item.apple_place_id, `${at}.apple_place_id`, 300) ?? "",
        photos(item.photos, `${at}.photos`) ?? "[]",
        pages(item.pages, `${at}.pages`) ?? "[]",
        attendees(item.attendees, `${at}.attendees`) ?? "[]",
        until,
        warning(item.warning, `${at}.warning`) ?? "",
        now,
        now
      )
      ids.push(id)
    }
    d.exec("commit")
  } catch (error) {
    d.exec("rollback")
    throw error
  }
  if (trip) changed(trip.id)
  changed(null, who.id)
  return ids.map((id) =>
    toPlace(d.prepare("select * from places where id = ?").get(id) as Row)
  )
}

/** One place by id, for a preview before a delete. */
export function placeById(id: string, who: Viewer = OWNER_VIEWER) {
  return requirePlace(id, who)
}

/** A place on a trip, or one `who` saved; another person's saved place answers like a missing one. */
function requirePlace(
  id: unknown,
  who: Viewer
): Place & { savedBy: string | null } {
  if (typeof id !== "string") throw new InputError("id is required")
  const row = db().prepare("select * from places where id = ?").get(id)
  if (!row || (row.trip_id === null && row.user_id !== who.id))
    throw new InputError(
      `no place "${id}"; get_trip and list_saved list the place ids`
    )
  return {
    ...toPlace(row),
    savedBy: row.user_id === null ? null : String(row.user_id),
  }
}

/**
 * Changes the fields given. day=null moves a planned place to the saved places of `who`; a day
 * moves a saved place onto a trip, which `trip` names.
 */
export function updatePlace(input: Row, who: Viewer = OWNER_VIEWER): Place {
  const place = requirePlace(input.id, who)
  // A day puts it on a trip (its own, or the one named for a saved place); no day makes it saved.
  const day = input.day === null ? null : (date(input.day, "day") ?? place.day)
  const trip = day ? requireTrip(place.tripId ?? input.trip) : null
  if (trip) checkDay(trip, day)
  const until =
    !day || input.until === null
      ? null
      : (date(input.until, "until") ?? place.until)
  if (trip) checkUntil(trip, day, until)
  const tripId = trip ? trip.id : null
  const owner = trip ? null : (place.savedBy ?? who.id)
  const next = {
    day,
    until,
    position:
      typeof input.position === "number"
        ? Math.trunc(input.position)
        : place.position,
    time:
      input.time === undefined
        ? place.time
        : (clock(input.time, "time") ?? null),
    name: text(input.name, "name", 200) || place.name,
    nameZh: text(input.name_zh, "name_zh", 200) ?? place.nameZh,
    category: category(input.category) ?? place.category,
    lat: coord(input.lat, "lat", 90) ?? place.lat,
    lng: coord(input.lng, "lng", 180) ?? place.lng,
    address: text(input.address, "address") ?? place.address,
    note: text(input.note, "note", 2000) ?? place.note,
    url: text(input.url, "url") ?? place.url,
    googlePlaceId:
      text(input.google_place_id, "google_place_id", 300) ??
      place.googlePlaceId,
    applePlaceId:
      text(input.apple_place_id, "apple_place_id", 300) ?? place.applePlaceId,
    photos: photos(input.photos, "photos") ?? JSON.stringify(place.photos),
    pages: pages(input.pages, "pages") ?? JSON.stringify(place.pages),
    attendees:
      attendees(input.attendees, "attendees") ??
      JSON.stringify(place.attendees.map((p) => p.id)),
    warning: warning(input.warning, "warning") ?? place.warning,
  }
  db()
    .prepare(
      "update places set trip_id = ?, user_id = ?, day = ?, position = ?, time = ?, name = ?, name_zh = ?, category = ?, lat = ?, lng = ?, address = ?, note = ?, url = ?, google_place_id = ?, apple_place_id = ?, photos = ?, pages = ?, attendees = ?, until = ?, warning = ?, updated_at = ? where id = ?"
    )
    .run(
      tripId,
      owner,
      next.day,
      next.position,
      next.time,
      next.name,
      next.nameZh,
      next.category,
      next.lat,
      next.lng,
      next.address,
      next.note,
      next.url,
      next.googlePlaceId,
      next.applePlaceId,
      next.photos,
      next.pages,
      next.attendees,
      next.until,
      next.warning,
      Date.now(),
      place.id
    )
  changed(place.tripId, place.savedBy)
  if (tripId !== place.tripId) changed(tripId, owner)
  return toPlace(
    db().prepare("select * from places where id = ?").get(place.id) as Row
  )
}

export function deletePlaces(ids: unknown, who: Viewer = OWNER_VIEWER) {
  if (!Array.isArray(ids) || ids.length === 0)
    throw new InputError("ids must be a list of place ids")
  const places = ids.map((id) => requirePlace(id, who))
  for (const p of places)
    db().prepare("delete from places where id = ?").run(p.id)
  for (const tripId of new Set(places.map((p) => p.tripId)))
    changed(tripId, who.id)
  return { deleted: places.map((p) => p.id) }
}

/** Whether a person is on a trip: the owner is on every one. */
function onTrip(tripId: string, who: Viewer) {
  return (
    who.owner ||
    db()
      .prepare("select 1 from trip_members where trip_id = ? and user_id = ?")
      .get(tripId, who.id) !== undefined
  )
}

/** The trip, when the person is on it; another trip answers like a missing one. */
function tripFor(tripId: unknown, who: Viewer): Trip {
  if (typeof tripId !== "string" || !onTrip(tripId, who))
    throw new InputError(
      `no trip "${typeof tripId === "string" ? tripId : ""}"`
    )
  return requireTrip(tripId)
}

/** A saved place the trip shows this person (theirs or a co-traveler's), by the id the trip gave it. */
function savedOn(trip: Trip, id: unknown, who: Viewer): Place {
  const place = getTrip(trip.id, who)!.places.find(
    (p) => !p.tripId && p.id === id
  )
  if (!place)
    throw new InputError(
      `no saved place "${typeof id === "string" ? id : ""}" on this trip`
    )
  return place
}

const COLUMNS =
  "country, position, time, until, name, name_zh, category, lat, lng, address, note, url, google_place_id, apple_place_id, photos, pages, warning"

/** A copy of a place as a new row: planned on a trip for one person, or saved by one person. */
function copy(
  from: string,
  to: {
    tripId: string | null
    userId: string | null
    day: string | null
    attendees: string
  }
) {
  const id = newId()
  const now = Date.now()
  db()
    .prepare(
      `insert into places (id, trip_id, user_id, day, attendees, created_at, updated_at, ${COLUMNS})
       select ?, ?, ?, ?, ?, ?, ?, ${COLUMNS} from places where id = ?`
    )
    .run(id, to.tripId, to.userId, to.day, to.attendees, now, now, from)
  return id
}

/** A planned place that is this person's own (they alone go), on this trip; anything else answers like a missing one. */
function mine(trip: Trip, id: unknown, who: Viewer): Row {
  const row =
    typeof id === "string"
      ? db()
          .prepare("select * from places where id = ? and trip_id = ?")
          .get(id, trip.id)
      : undefined
  if (!row || String(row.attendees) !== JSON.stringify([who.id]))
    throw new InputError(
      `no place "${typeof id === "string" ? id : ""}" of yours on this trip`
    )
  return row as Row
}

/**
 * Puts a saved place on a day of the trip, for this person alone; the saved place stays saved for
 * everyone. Body fields: place (a saved place's id from the trip), day, and time if any.
 */
export function planSaved(tripId: unknown, input: Row, who: Viewer): Place {
  const trip = tripFor(tripId, who)
  const saved = savedOn(trip, input.place, who)
  const day = date(input.day, "day")
  if (!day) throw new InputError("day is required")
  checkDay(trip, day)
  const time = clock(input.time, "time") ?? null
  const d = db()
  const last = d
    .prepare(
      "select max(position) as p from places where trip_id = ? and day = ?"
    )
    .get(trip.id, day) as { p: number | null }
  const id = copy(saved.id, {
    tripId: trip.id,
    userId: null,
    day,
    attendees: JSON.stringify([who.id]),
  })
  d.prepare(
    "update places set position = ?, time = ?, until = null where id = ?"
  ).run((last.p ?? -1) + 1, time, id)
  changed(trip.id)
  return toPlace(d.prepare("select * from places where id = ?").get(id) as Row)
}

/** Moves or times one of this person's own planned places: day, time (null clears it), position. */
export function changeMine(
  tripId: unknown,
  id: unknown,
  input: Row,
  who: Viewer
): Place {
  const trip = tripFor(tripId, who)
  const row = mine(trip, id, who)
  const day = input.day === undefined ? String(row.day) : date(input.day, "day")
  if (!day) throw new InputError("day must be a day of the trip")
  checkDay(trip, day)
  const time =
    input.time === undefined
      ? row.time == null
        ? null
        : String(row.time)
      : (clock(input.time, "time") ?? null)
  if (
    input.position !== undefined &&
    !(Number.isSafeInteger(input.position) && Number(input.position) >= 0)
  )
    throw new InputError("position must be a whole number, 0 or more")
  const position =
    input.position === undefined ? Number(row.position) : Number(input.position)
  // A stay keeps its nights: check-out moves with check-in.
  const shift = (d: string, by: number) =>
    new Date(Date.parse(`${d}T00:00:00Z`) + by * 86_400_000)
      .toISOString()
      .slice(0, 10)
  const nights =
    row.until == null
      ? null
      : (Date.parse(`${row.until}T00:00:00Z`) -
          Date.parse(`${row.day}T00:00:00Z`)) /
        86_400_000
  const until =
    nights == null
      ? null
      : day === String(row.day)
        ? String(row.until)
        : shift(day, nights)
  if (until && day !== String(row.day)) checkDay(trip, until)
  db()
    .prepare(
      "update places set day = ?, until = ?, time = ?, position = ?, updated_at = ? where id = ?"
    )
    .run(day, until, time, position, Date.now(), row.id as string)
  changed(trip.id)
  return toPlace(
    db()
      .prepare("select * from places where id = ?")
      .get(row.id as string) as Row
  )
}

/** Takes one of this person's own planned places off the trip. */
export function dropMine(tripId: unknown, id: unknown, who: Viewer) {
  const trip = tripFor(tripId, who)
  const row = mine(trip, id, who)
  db()
    .prepare("delete from places where id = ?")
    .run(row.id as string)
  changed(trip.id)
  return { deleted: [String(row.id)] }
}

/** Saves a place a co-traveler saved, as this person's own too; saving it twice keeps one. */
export function saveToo(tripId: unknown, id: unknown, who: Viewer): Place {
  const trip = tripFor(tripId, who)
  const shown = getTrip(trip.id, who)!.places.filter((p) => !p.tripId)
  if (!shown.some((p) => p.id === id)) {
    // A retry: the trip now shows the person's own copy instead of the co-traveler's row they named.
    const row =
      typeof id === "string"
        ? db()
            .prepare("select * from places where id = ? and trip_id is null")
            .get(id)
        : undefined
    const team = members(trip.id).map((m) => m.id)
    const [s, w, n, e] = trip.areaBox ?? [0, 0, 0, 0]
    const inside = (r: Row) =>
      String(r.country) === trip.country &&
      (!trip.areaBox ||
        (Number(r.lat) >= s &&
          Number(r.lat) <= n &&
          Number(r.lng) >= w &&
          Number(r.lng) <= e))
    const mine =
      row && team.includes(String(row.user_id)) && inside(row as Row)
        ? shown.find(
            (p) =>
              p.savers?.some((s) => s.id === who.id) &&
              samePlace(p, toPlace(row as Row))
          )
        : undefined
    if (mine) return mine
  }
  const saved = savedOn(trip, id, who)
  if (saved.savers?.some((s) => s.id === who.id)) return saved
  const own = copy(saved.id, {
    tripId: null,
    userId: who.id,
    day: null,
    attendees: "[]",
  })
  changed(null, who.id)
  // The trip now shows the person's own copy for the place.
  return savedOn(trip, own, who)
}

/** Takes a place off this person's saved places; co-travelers who saved it keep theirs. */
export function unsave(id: unknown, who: Viewer) {
  const row =
    typeof id === "string"
      ? db()
          .prepare(
            "select id from places where id = ? and trip_id is null and user_id = ?"
          )
          .get(id, who.id)
      : undefined
  if (!row)
    throw new InputError(
      `no saved place "${typeof id === "string" ? id : ""}" of yours`
    )
  db().prepare("delete from places where id = ?").run(String(row.id))
  changed(null, who.id)
  return { deleted: [String(row.id)] }
}

/**
 * Deletes a person and everything that is theirs alone: their saved places and shares, the planned
 * places only they go to, their trip memberships and every sign-in. On a place they share with
 * others, only their name goes. The owner cannot be deleted. App Review asks this of any app that
 * makes accounts (guideline 5.1.1(v)).
 */
export function deletePerson(userId: string) {
  if (userId === OWNER_VIEWER.id)
    throw new InputError("the owner cannot be deleted")
  const d = db()
  const touched = new Set(tripsOf(userId))
  const alone = JSON.stringify([userId])
  d.exec("begin")
  try {
    d.prepare("delete from places where user_id = ?").run(userId)
    // A planned place only they go to. A saved place is someone else's even when it names only them.
    for (const r of d
      .prepare(
        "select trip_id from places where trip_id is not null and attendees = ?"
      )
      .all(alone))
      touched.add(String(r.trip_id))
    d.prepare(
      "delete from places where trip_id is not null and attendees = ?"
    ).run(alone)
    const named = d
      .prepare(
        "select id, trip_id, attendees from places where attendees like ?"
      )
      .all(`%${JSON.stringify(userId)}%`) as {
      id: string
      trip_id: string | null
      attendees: string
    }[]
    for (const row of named) {
      const rest = (JSON.parse(row.attendees) as string[]).filter(
        (id) => id !== userId
      )
      if (rest.length === JSON.parse(row.attendees).length) continue
      // A planned place left here still has others on it; only a saved place can end up with [].
      d.prepare("update places set attendees = ? where id = ?").run(
        JSON.stringify(rest),
        row.id
      )
      if (row.trip_id) touched.add(row.trip_id)
    }
    // Their Apple ID may not sign up again for a day: deleting cannot reset the daily caps.
    for (const r of d
      .prepare("select sub from apple_ids where user_id = ?")
      .all(userId))
      d.prepare(
        "insert or replace into deleted_apple_ids (sub_hash, deleted_at) values (?, ?)"
      ).run(
        createHash("sha256").update(String(r.sub)).digest("hex"),
        Date.now()
      )
    for (const table of [
      "shares",
      "trip_members",
      "logins",
      "app_logins",
      "apple_ids",
    ])
      d.prepare(`delete from ${table} where user_id = ?`).run(userId)
    d.prepare("delete from users where id = ?").run(userId)
    d.exec("commit")
  } catch (error) {
    d.exec("rollback")
    throw error
  }
  emit(saved(userId))
  for (const trip of touched) emit(trip)
}
