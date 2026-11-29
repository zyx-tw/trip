// The zyx app's sign-in sheet closes on this address before it loads; a browser that lands here has nothing to do.
export function GET() {
  return new Response("回到 zyx app", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } })
}
