import type { Metadata } from "next"

import { Section, UPDATED } from "@/components/legal"
import { TaskShell } from "@/components/task-shell"

export const metadata: Metadata = { title: "使用條款 | .trip" }

export default function Page() {
  return (
    <TaskShell title="使用條款" description={`更新於 ${UPDATED}`}>
      <div className="flex flex-col gap-10">
        <Section title="服務">
          <p>.trip 是免費的旅行規劃工具，目前在測試階段。</p>
          <p>功能可能隨時改變、中斷或停止。</p>
        </Section>
        <Section title="帳號">
          <p>一個人用一個帳號。你要為帳號下的內容負責。</p>
        </Section>
        <Section title="使用規範">
          <p>請不要攻擊服務、大量自動發送請求，或上傳違法、侵害他人權利的內容。</p>
          <p>每個帳號每天的使用量有上限。</p>
        </Section>
        <Section title="你的內容">
          <p>你建立的內容仍屬於你。你授權我們為了提供服務而保存和處理它。</p>
          <p>你分享的貼文屬於原作者。app 只為了整理地點而保存它的網址和文字。</p>
        </Section>
        <Section title="地點與交通資訊">
          <p>地點、路線和時刻表來自第三方服務，可能不準確。出發前請再確認。</p>
        </Section>
        <Section title="責任">
          <p>服務依現狀提供，不保證不中斷或沒有錯誤。</p>
          <p>在法律允許的範圍內，我們不負責因使用服務造成的間接損失。</p>
        </Section>
        <Section title="停用與刪除">
          <p>違反本條款的帳號可能被停用。你可以隨時在 app 裡刪除帳號。</p>
        </Section>
        <Section title="變更與準據法">
          <p>條款更新時，本頁的日期會跟著改。本條款以中華民國法律為準。</p>
        </Section>
        <Section title="聯絡">
          <p>
            有問題請寫信到{" "}
            <a href="mailto:mail@zyx.tw" className="text-foreground underline underline-offset-4">
              mail@zyx.tw
            </a>
            。
          </p>
        </Section>
      </div>
    </TaskShell>
  )
}
