import { expect, test } from "bun:test"

import { decode, findPlace, isAddress, parsePost, readPost } from "./lookup"

const page = `<html><head>
<meta property="og:title" content="TRAVELER Luxe (&#064;traveler) on Instagram: &quot;caption&quot;" />
<meta property="og:description" content="神保町&#x5FC5;去&amp;
📍 矢口書店
add 東京都千代田区神田神保町2-5-1" />
<meta content="https://cdn.example/a.jpg" property="og:image" />
<meta property="og:url" content="https://www.instagram.com/p/ABC/?igsh=x" />
</head></html>`

test("a post's preview tags give its author, caption and pictures", () => {
  const post = parsePost(page, new URL("https://www.instagram.com/p/ABC/?evlk=1"))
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
  await expect(readPost("http://www.instagram.com/p/A/")).rejects.toThrow("https Instagram or Threads")
  await expect(readPost("https://evil.example/p/A/")).rejects.toThrow("https Instagram or Threads")
  const hops: string[] = []
  const away = (async (url: URL) => {
    hops.push(url.toString())
    return new Response(null, { status: 302, headers: { location: "http://127.0.0.1:3000/" } })
  }) as unknown as typeof fetch
  await expect(readPost("https://www.threads.com/share/X", away)).rejects.toThrow("https Instagram or Threads")
  expect(hops).toEqual(["https://www.threads.com/share/X"])
  const share = (async (url: URL) =>
    url.pathname === "/share/X"
      ? new Response(null, { status: 302, headers: { location: "/@shop/post/Y?xmt=1" } })
      : new Response(page)) as unknown as typeof fetch
  expect((await readPost("https://www.threads.com/share/X", share)).author).toBe("TRAVELER Luxe (@traveler)")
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
    return Response.json([{ geometry: { coordinates: [139.756622, 35.695709] }, properties: { title: "東京都千代田区神田神保町二丁目５番" } }])
  }) as unknown as typeof fetch
  const { places } = await findPlace("東京都千代田区神田神保町2-5-1", "jp", get)
  expect(asked).toEqual(["msearch.gsi.go.jp"])
  expect(places[0]).toMatchObject({ lat: 35.695709, lng: 139.756622, source: "gsi" })
})
