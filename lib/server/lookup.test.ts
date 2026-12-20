import { expect, test } from "bun:test"

import {
  decode,
  findPlace,
  isAddress,
  merge,
  parsePost,
  readPost,
  threadOf,
} from "./lookup"

const page = `<html><head>
<meta property="og:title" content="TRAVELER Luxe (&#064;traveler) on Instagram: &quot;caption&quot;" />
<meta property="og:description" content="神保町&#x5FC5;去&amp;
📍 矢口書店
add 東京都千代田区神田神保町2-5-1" />
<meta content="https://cdn.example/a.jpg" property="og:image" />
<meta property="og:url" content="https://www.instagram.com/p/ABC/?igsh=x" />
</head></html>`

test("a post's preview tags give its author, caption and pictures", () => {
  const post = parsePost(
    page,
    new URL("https://www.instagram.com/p/ABC/?evlk=1")
  )
  expect(post.author).toBe("TRAVELER Luxe (@traveler)")
  expect(post.text).toContain("📍 矢口書店\nadd 東京都千代田区神田神保町2-5-1")
  expect(post.text.startsWith("神保町必去&")).toBe(true)
  expect(post.images).toEqual(["https://cdn.example/a.jpg"])
  expect(post.url).toBe("https://www.instagram.com/p/ABC/")
})

test("entities decode, unknown ones stay", () => {
  expect(decode("&lt;a&gt; &#064; &#x1F600; &bogus;")).toBe("<a> @ 😀 &bogus;")
})

test("only Instagram and Threads posts are read, and redirects stay there", async () => {
  await expect(readPost("http://www.instagram.com/p/A/")).rejects.toThrow(
    "https Instagram or Threads"
  )
  await expect(readPost("https://evil.example/p/A/")).rejects.toThrow(
    "https Instagram or Threads"
  )
  const hops: string[] = []
  const away = (async (url: URL) => {
    hops.push(url.toString())
    return new Response(null, {
      status: 302,
      headers: { location: "http://127.0.0.1:3000/" },
    })
  }) as unknown as typeof fetch
  await expect(
    readPost("https://www.threads.com/share/X", away)
  ).rejects.toThrow("https Instagram or Threads")
  expect(hops).toEqual(["https://www.threads.com/share/X"])
  const share = (async (url: URL) =>
    url.pathname === "/share/X"
      ? new Response(null, {
          status: 302,
          headers: { location: "/@shop/post/Y?xmt=1" },
        })
      : new Response(page)) as unknown as typeof fetch
  expect(
    (await readPost("https://www.threads.com/share/X", share)).author
  ).toBe("TRAVELER Luxe (@traveler)")
})

test("a Japanese street address goes to the address register", async () => {
  expect(isAddress("東京都千代田区神田神保町1－6 サンビルＢ1")).toBe(true)
  expect(isAddress("〒101-0051 東京都千代田区神田神保町2-5-1")).toBe(true)
  expect(isAddress("長野県北佐久郡軽井沢町軽井沢")).toBe(true)
  expect(isAddress("人形町今半")).toBe(false)
  expect(isAddress("矢口書店")).toBe(false)
  const asked: string[] = []
  const get = (async (url: string) => {
    asked.push(new URL(url).hostname)
    return Response.json([
      {
        geometry: { coordinates: [139.756622, 35.695709] },
        properties: { title: "東京都千代田区神田神保町二丁目５番" },
      },
    ])
  }) as unknown as typeof fetch
  const { places } = await findPlace(
    "東京都千代田区神田神保町2-5-1",
    "jp",
    undefined,
    get
  )
  expect(asked).toEqual(["msearch.gsi.go.jp"])
  expect(places[0]).toMatchObject({
    lat: 35.695709,
    lng: 139.756622,
    sources: ["gsi"],
  })
})

test("an Apple result near a Google one is the same business", () => {
  const g = {
    name: "人形町今半 人形町本店",
    address: "",
    lat: 35.6857703,
    lng: 139.7836715,
    google_place_id: "ChIJ1",
    sources: ["google" as const],
  }
  const near = {
    name: "今半 人形町本店",
    address: "",
    lat: 35.6857554,
    lng: 139.783634,
    apple_place_id: "I1",
    sources: ["apple" as const],
  }
  const far = {
    ...near,
    lat: 35.7074501,
    lng: 139.7725822,
    apple_place_id: "I2",
  }
  const out = merge([g], [near, far])
  expect(out).toHaveLength(2)
  expect(out[0]).toMatchObject({
    google_place_id: "ChIJ1",
    apple_place_id: "I1",
    sources: ["google", "apple"],
  })
  expect(out[1].apple_place_id).toBe("I2")
})

test("a Threads page gives the author's own replies that continue the post", () => {
  const node = (code: string, user: string, text: string, at: number) => ({
    node: { code, user: { username: user }, taken_at: at, caption: { text } },
  })
  const data = {
    root: {
      code: "ROOT",
      user: { username: "shop" },
      taken_at: 1,
      caption: { text: "first" },
    },
    a: {
      edges: [
        node("R2", "shop", "📍人形町今半", 3),
        node("R3", "shop", "more", 4),
      ],
    },
    b: {
      edges: [
        node("C1", "fan", "is it good?", 2),
        node("C2", "shop", "yes", 5),
      ],
    },
  }
  const html = `<script type="application/json" data-sjs>${JSON.stringify(data)}</script>`
  expect(threadOf(html, "shop", "ROOT")).toEqual(["📍人形町今半", "more"])
  const post = parsePost(
    `<meta property="og:title" content="Shop (&#064;shop) on Threads" />${html}`,
    new URL("https://www.threads.com/@shop/post/ROOT")
  )
  expect(post.thread).toEqual(["📍人形町今半", "more"])
})

test("opening hours become one line, with runs of the same hours merged", async () => {
  const { hoursLine } = await import("./lookup")
  const same = [
    "星期一",
    "星期二",
    "星期三",
    "星期四",
    "星期五",
    "星期六",
    "星期日",
  ].map((d) => `${d}: 11:00 – 20:00`)
  expect(hoursLine(same)).toBe("每天 11:00 – 20:00")
  const week = [...same.slice(0, 5), "星期六: 休息", "星期日: 休息"]
  expect(hoursLine(week)).toBe("週一至週五 11:00 – 20:00；週六至週日 休息")
  expect(
    hoursLine(["星期一: 10:00 – 18:00", "星期二: 休息", ...same.slice(2)])
  ).toBe("週一 10:00 – 18:00；週二 休息；週三至週日 11:00 – 20:00")
  expect(hoursLine(same.slice(0, 3))).toBe("")
})
