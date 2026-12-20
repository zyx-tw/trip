import { expect, test } from "bun:test"

import { mapLinks, parseList, placeOf, readMapLink } from "./gmaps"

// Trimmed from a real getlist answer: the guard prefix, the list envelope and 2 entries.
const LIST = `)]}'
[[["EC2w1-8vqUzNC1x8KRQGUA",1,null,1,1],4,[2,1,"https://www.google.com/maps/placelists/list/EC2w1-8vqUzNC1x8KRQGUA"],["Esther Lee","",""],"東京17座特色公廁","",null,null,[[null,[null,null,"",null,"",[null,null,35.6533179,139.7211302],["1","2"]],"Hiroo Higashi Park Public Toilet","17"],[null,[null,null,"",null,"渋谷区恵比寿南1",[null,null,35.6474265,139.7094421],["3","4"]],"Ebisu Station West Exit Public Toilet",""],[null,[null,null,"",null,"",[null,null,null,null]],"No pin",""]],[],[1,0],[1,0],17]]`

test("parseList reads the title and every place with a pin", () => {
  const list = parseList(LIST)
  expect(list?.title).toBe("東京17座特色公廁")
  expect(list?.places).toEqual([
    {
      name: "Hiroo Higashi Park Public Toilet",
      address: "",
      lat: 35.6533179,
      lng: 139.7211302,
      note: "17",
    },
    {
      name: "Ebisu Station West Exit Public Toilet",
      address: "渋谷区恵比寿南1",
      lat: 35.6474265,
      lng: 139.7094421,
      note: "",
    },
  ])
  expect(parseList("not json")).toBeNull()
  expect(parseList(")]}'\n[null]")).toBeNull()
})

test("mapLinks finds Google Maps links and nothing else", () => {
  const text = `總共有17座公廁👇
https://maps.app.goo.gl/ebnppPfcrR94GEsY7
(https://www.google.com/maps/place/Foo/@35.1,139.2,17z) https://example.com/maps/x https://maps.app.goo.gl/ebnppPfcrR94GEsY7`
  expect(mapLinks(text)).toEqual([
    "https://maps.app.goo.gl/ebnppPfcrR94GEsY7",
    "https://www.google.com/maps/place/Foo/@35.1,139.2,17z",
  ])
})

test("placeOf prefers the pin over the camera", () => {
  const url = new URL(
    "https://www.google.com/maps/place/%E6%B7%BA%E8%8D%89%E5%AF%BA/@35.71,139.79,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d35.7147651!4d139.7966553"
  )
  expect(placeOf(url)).toEqual({
    name: "淺草寺",
    address: "",
    lat: 35.7147651,
    lng: 139.7966553,
    note: "",
  })
  expect(
    placeOf(new URL("https://www.google.com/maps/@35.1,139.2,17z"))
  ).toBeNull()
})

test("readMapLink follows a short link to the list, and refuses to leave Google", async () => {
  const seen: string[] = []
  const get = (async (input: string | URL) => {
    const url = String(input)
    seen.push(url)
    if (url.startsWith("https://maps.app.goo.gl/"))
      return new Response(null, {
        status: 302,
        headers: {
          location:
            "https://www.google.com/maps/@/data=!3m1!4b1!4m3!11m2!2sEC2w1-8vqUzNC1x8KRQGUA!3e3",
        },
      })
    if (url.startsWith("https://maps.app.goo.gl/evil"))
      return new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1/" },
      })
    return new Response(LIST)
  }) as typeof fetch
  const found = await readMapLink(
    "https://maps.app.goo.gl/ebnppPfcrR94GEsY7",
    get
  )
  expect(found?.title).toBe("東京17座特色公廁")
  expect(found?.places.length).toBe(2)
  // The list page itself is never loaded, only the endpoint behind it.
  expect(seen[1]).toContain("/maps/preview/entitylist/getlist?pb=")
  expect(seen[1]).toContain("EC2w1-8vqUzNC1x8KRQGUA")

  const away = (async () =>
    new Response(null, {
      status: 302,
      headers: { location: "http://127.0.0.1/maps" },
    })) as unknown as typeof fetch
  expect(await readMapLink("https://maps.app.goo.gl/x", away)).toBeNull()
})
