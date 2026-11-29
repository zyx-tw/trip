import type { Country } from "."
import { applePlace, googlePlace } from "./links"

export const tw: Country = {
  code: "tw",
  name: "台灣",
  timeZone: "Asia/Taipei",
  placeLinks: (p) => [...googlePlace(p), ...applePlace(p)],
}
