/** Once per server start: shares cut off by a restart read again without waiting for someone to open the inbox. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const { resume } = await import("./lib/server/inbox")
  const tick = () => {
    try {
      resume()
    } catch (error) {
      console.error("resume shares", error)
    }
  }
  // A share counts as cut off only after STALE_MS, so look again every few minutes.
  setInterval(tick, 5 * 60_000).unref()
  setTimeout(tick, 10_000).unref()
}
