// The zyx app's sign-in sheet closes on this address before it loads. The Trip app's sheet waits for
// its own scheme instead, so here the code goes on to it; the code is useless without the verifier
// that only the app that asked holds (PKCE). Anything else gets a plain page.
const CODE = /^[A-Za-z0-9_-]{43}$/

export function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code") ?? ""
  if (CODE.test(code))
    return new Response(null, {
      status: 302,
      headers: { location: `tw.zyx.trip://app/done?code=${code}`, "cache-control": "no-store" },
    })
  return new Response("回到 app", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } })
}
