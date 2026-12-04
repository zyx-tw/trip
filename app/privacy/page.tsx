import type { Metadata } from "next"

import { Section, UPDATED } from "@/components/legal"
import { TaskShell } from "@/components/task-shell"

export const metadata: Metadata = { title: "隱私權政策 | .trip" }

export default function Page() {
  return (
    <TaskShell title="隱私權政策" description={`更新於 ${UPDATED}`}>
      <div className="flex flex-col gap-10">
        <Section title="適用範圍">
          <p>
            本政策適用於 .trip iPhone app 和 trip.zyx.tw，由詹詠翔（Loki）經營。
          </p>
        </Section>
        <Section title="登入">
          <p>你用「以 Apple 登入」建立帳號。</p>
          <p>
            我們保存 Apple 給的帳號識別碼，以及你同意提供的名字。我們不要求信箱，也拿不到你的
            Apple ID 密碼。
          </p>
        </Section>
        <Section title="你提供的內容">
          <p>我們保存你分享進來的貼文網址和文字，以及收藏的地點、行程和備註。</p>
          <p>這些內容只用來讓 app 運作。同一趟旅行的成員看得到你在這趟旅行的內容。</p>
        </Section>
        <Section title="位置">
          <p>
            你查路線或看附近的收藏時，app 會把當下位置送到伺服器計算。我們不建立你的位置紀錄。
          </p>
        </Section>
        <Section title="第三方服務">
          <p>我們只把完成功能所需的內容送給下列服務：</p>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            <li>Instagram、Threads：讀取你分享的公開貼文。</li>
            <li>Anthropic：貼文的文字，用來找出提到的地點。</li>
            <li>Google Places、Apple Maps、OpenStreetMap：地點名稱，用來查地址、照片和座標。</li>
            <li>Transitous：起點和終點的座標，用來查大眾運輸路線。</li>
          </ul>
        </Section>
        <Section title="伺服器紀錄">
          <p>每個請求會記錄 IP 位址、路徑和回應，只用來除錯和防止濫用。</p>
        </Section>
        <Section title="不做的事">
          <p>我們不賣資料、不放廣告，也不追蹤你在其他 app 或網站的活動。</p>
        </Section>
        <Section title="刪除帳號">
          <p>在 app 左上角的「關於」按「刪除帳號」，就會刪除你的帳號、收藏和分享紀錄。</p>
          <p>
            為了防止濫用，我們保留 Apple 識別碼的雜湊值。同一個 Apple ID 在刪除後 24
            小時內不能重新註冊。
          </p>
        </Section>
        <Section title="聯絡">
          <p>
            想知道我們保存了你哪些資料，或請我們刪除，寫信到{" "}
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
