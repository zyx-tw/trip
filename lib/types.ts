export const CATEGORIES = [
  "sight",
  "park",
  "museum",
  "food",
  "yakiniku",
  "bar",
  "cafe",
  "sweets",
  "shop",
  "onsen",
  "hotel",
  "station",
  "airport",
  "toilet",
  "other",
] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABEL: Record<Category, string> = {
  sight: "景點",
  park: "公園",
  museum: "博物館",
  food: "餐廳",
  yakiniku: "燒肉",
  bar: "酒吧",
  cafe: "咖啡",
  sweets: "甜點",
  shop: "商店",
  onsen: "溫泉",
  hotel: "住宿",
  station: "車站",
  airport: "機場",
  toilet: "廁所",
  other: "其他",
}

/** The pin on the map and the mark in the list for each category. U+FE0F asks for the emoji, not the text glyph. */
export const CATEGORY_EMOJI: Record<Category, string> = {
  sight: "⛩️",
  park: "🌳",
  museum: "🏛️",
  food: "🍜",
  yakiniku: "🥩",
  bar: "🍺",
  cafe: "\u2615\ufe0f",
  sweets: "🍧",
  shop: "🛍️",
  onsen: "\u2668\ufe0f",
  hotel: "🏨",
  station: "🚉",
  airport: "\u2708\ufe0f",
  toilet: "🚻",
  other: "📍",
}

export type Place = {
  id: string
  /** The trip it is planned on, or null for a saved place, which belongs to a person instead. */
  tripId: string | null
  /** ISO 3166-1 alpha-2, lower case. */
  country: string
  /** The day it is planned for, YYYY-MM-DD, or null for a saved place. */
  day: string | null
  position: number
  /** When to be there, HH:MM in the trip's time zone, or null. Transit to it arrives by then. */
  time: string | null
  /** For a stay: the check-out day. Each day after \`day\` up to it starts here, and each night before it ends here. */
  until: string | null
  /** The name as written in the country, for example in Japanese. */
  name: string
  /** The name in Traditional Chinese, empty when it is the same. */
  nameZh: string
  category: Category
  /** Its dish when the name or note names one, else its category's emoji. */
  emoji: string
  lat: number
  lng: number
  address: string
  note: string
  url: string
  /** The place's business page in Google Maps; empty when it has none. */
  googlePlaceId: string
  /** The place's business page in Apple Maps; empty when it has none. */
  applePlaceId: string
  /**
   * Why the place may disappoint, with its source, in one line, for example
   * "Google 3.4 (2,100 reviews): several say the meat was not fresh". '' for none.
   */
  warning: string
  /** Pictures of the place, https addresses, shown when it is selected. */
  photos: string[]
  /** Other pages about the place: its own site, Instagram, Tabelog. */
  pages: PageLink[]
  /** Who goes; empty means everyone on the trip. */
  attendees: Person[]
  /**
   * For a saved place: everyone on the trip who saved it, the same place saved twice counting once.
   * Absent on a planned place and on a person's own list.
   */
  savers?: Person[]
}

/** Someone who signed in through auth.zyx.tw. The owner's id is "owner". */
export type Person = { id: string; name: string }

export type PageLink = { label: string; url: string }

export type Trip = {
  id: string
  title: string
  /** ISO 3166-1 alpha-2, lower case: jp, kr. */
  country: string
  /** YYYY-MM-DD; both are '' for a trip that covers an area with no dates. */
  startDate: string
  endDate: string
  note: string
  /** The area the trip covers, for example Hsinchu City; '' for none. */
  area: string
  /** The area's box as [south, west, north, east]; its saved places are those inside. Null: the whole country. */
  areaBox: [number, number, number, number] | null
}

/** A trip with its places and the people who may see it, the owner first. */
/** A trip as one person sees it; `you` is their user id, to tell their own places apart. */
export type TripWithPlaces = Trip & {
  members: Person[]
  places: Place[]
  you: string
}

/** One way to get from a place to the next one on the same day. */
export type Leg = {
  /** The day it is travelled, YYYY-MM-DD. */
  day: string
  from: string
  to: string
  mode: "walk" | "transit"
  minutes: number
  meters: number
  /** [lng, lat] points of a walk, for the map. */
  line?: [number, number][]
  /** Each ride of a transit trip, in order. */
  rides?: Ride[]
}

export type Ride = {
  name: string
  from: string
  to: string
  /** HH:MM in the trip's time zone. */
  departs: string
  arrives: string
  headsign: string
}
