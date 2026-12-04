import { TaskShell } from "@/components/task-shell"

// trip.zyx.tw only introduces the app: trips are planned in the iPhone app.
export default function Page() {
  return (
    <TaskShell title=".trip" description="和朋友一起規劃旅行的 iPhone app。">
      <ul className="flex flex-col gap-3">
        <li>把 Instagram、Threads 的貼文分享進來，自動整理成收藏的地點。</li>
        <li>同行的人共用收藏，每天的行程各自排。</li>
        <li>在地圖上看路線、車站出口和下一班車。</li>
      </ul>
      <p className="mt-15 text-muted-foreground">
        目前只開放受邀的朋友用 TestFlight 測試。
      </p>
    </TaskShell>
  )
}
