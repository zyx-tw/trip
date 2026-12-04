import { TaskShell } from "@/components/task-shell"

// trip.zyx.tw only introduces the app: trips are planned in the iPhone app.
export default function Page() {
  return (
    <TaskShell title=".trip">
      <ul className="flex flex-col gap-3">
        <li>貼文變收藏</li>
        <li>共用收藏</li>
        <li>路線與班次</li>
      </ul>
    </TaskShell>
  )
}
