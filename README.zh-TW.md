<!-- 翻譯自 README.md(2026-12-11 版)。只翻 "For AI agents" 以上的章節，英文版更新時一起改。 -->

<div align="center">

<h1>trip</h1>

<p><strong>trip.zyx.tw 的旅行地圖：每天的地點、地圖連結與交通，由 agent 編輯。</strong></p>

[![CI](https://img.shields.io/github/actions/workflow/status/zyx-tw/trip/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/zyx-tw/trip/actions)
[![Live](https://img.shields.io/badge/live-trip.zyx.tw-000000?style=flat-square)](https://trip.zyx.tw)
[![License](https://img.shields.io/github/license/zyx-tw/trip?style=flat-square)](LICENSE)

[English](README.md) | **繁體中文** | [简体中文](README.zh-CN.md)

</div>

每趟旅行分成幾天，每天有依序排好的地點，每個地點都能用當地人常用的地圖 app 打開。agent 透過 MCP 新增、修改與刪除地點，開著的頁面會立刻更新。

## 功能

- **畫出旅程**：地圖上的地點，每天一種圖釘顏色，下方列出每一天。
- **每個地點兩個名字**：當地語言的正式名稱，加上繁體中文名稱。
- **哪裡都能打開**：每個地點都有 Google Maps 與 Apple Maps 連結，以及前往的大眾運輸路線。
- **串起一整天**：兩個地點之間的步行(時間、距離、地圖上的路徑)。超過 1.5 km 時，改給要搭的火車或公車。
- **和人分享**：擁有者看得到所有旅程，成員只能讀自己的旅程。地點可以指定誰會去(`attendees`)，空白代表所有人。

## 快速開始

打開 [trip.zyx.tw](https://trip.zyx.tw)。

在本機執行：

```sh
bun install
TRIP_OPEN_DEV=1 TRIP_TOKEN=$(openssl rand -hex 32) bun run dev
```

頁面開在 `http://localhost:3000`。`TRIP_OPEN_DEV=1` 會把每個請求當成已登入，正式環境會拒絕它。

## 使用方式

agent 透過 `/mcp` 的 MCP 編輯旅程，使用 bearer token `TRIP_TOKEN`：

| 類別 | 工具 |
|------|------|
| 旅程 | `list_trips`、`get_trip`、`save_trip`、`delete_trip`、`set_trip_members`、`list_people` |
| 地點 | `add_places`、`update_place`、`delete_places`、`find_place` |
| 交通 | `plan_route`、`find_stations`、`station_departures` |
| 貼文 | `read_post`、`share_post`、`list_shares` |

`delete_trip`、`delete_places` 與 `set_trip_members` 要呼叫 2 次：帶 `dry_run: true` 不改任何東西，回預覽與一組確認碼；同樣的參數加上 `confirm`(那組碼，10 分鐘內有效)才執行。沒帶碼回 `confirm_required`，碼錯或過期回 `confirm_mismatch`。端點同時支援 MCP 2026-07-28 與 2025 的 `initialize`，並拒絕工具沒定義的參數。

app 用 MCP token 或唯讀的 `TRIP_READ_TOKEN` 呼叫 HTTP API。路由清單見[英文版的 Usage](README.md#usage)。

已登入的人與 MCP token(唯讀 token 不行)可以把貼文連結或文字 `POST /api/saved/shares`。伺服器會讀它，把裡面的地點加進收藏。`GET /api/saved/shares` 顯示收件匣。

## 設定

| 參數 | 作用 | 預設 |
|------|------|------|
| `TRIP_ORIGIN` | app 的公開網址 | `https://trip.zyx.tw` |
| `TRIP_TOKEN` | MCP bearer token，32 字元以上。留空就關閉 MCP | 空 |
| `TRIP_READ_TOKEN` | 只能讀取的 token，給 iOS app 用 | 空 |
| `TRIP_GOOGLE_PLACES_KEY` | `find_place` 用的 Google Places API (New) key。沒有時改用 OpenStreetMap | 空 |
| `TRIP_APPLE_TEAM_ID`、`TRIP_APPLE_MAPS_KEY_ID`、`TRIP_APPLE_MAPS_KEY` | Apple Maps Server API key。team id 也用於 Apple 登入時指認 app | 空 |
| `TRIP_ANTHROPIC_KEY` | 從分享的貼文挑出地點的 Claude API key。沒有時分享都會失敗 | 空 |
| `TRIP_VERSION`、`TRIP_BIND`、`TRIP_PORT` | `compose.yaml` 用的映像 tag、綁定位址與 port | `latest`、`127.0.0.1`、`3000` |

## 運作方式

```mermaid
flowchart LR
  A[Agent] -- MCP --> S[Next.js app]
  B[Browser or iOS app] --> S
  S --> D[(SQLite trip.db)]
  S --> O[OSRM walks, Transitous timetables, OpenFreeMap tiles]
```

一個 Next.js app 提供頁面、MCP 與 API，旅程存在 SQLite。步行、時刻表與地圖圖磚來自社群服務。token 與 API key 放在主機的 `.env`。

## 國家

每個國家不同的部分都在 `lib/countries/<code>.ts`：地圖 app 與它們的連結。新增國家只要一個檔案，再在 `lib/countries/index.ts` 加一行。

## 登入

擁有者用 passkey 透過 auth.zyx.tw 登入。其他人用 Apple ID 登入 trip app(`/api/app/apple`)。新的 Apple ID 會成為新的人，絕不會是擁有者。要讓擁有者也能用 Apple 登入，先用 Apple 登入一次且不存任何東西，再在 `/data/trip.db` 把那個 Apple ID 指向擁有者。開啟外鍵時，如果那個人已經存過東西，最後一行會失敗，整個 transaction 也一起失敗：

```sql
pragma foreign_keys = on;
begin;
update apple_ids set user_id = 'owner' where user_id = '<the new apple- id>';
delete from users where id = '<the new apple- id>';
commit;
```

把 Apple ID 指到別處或刪掉那一列，會立刻結束它的登入(`apple_ids` 上的 trigger)。在 auth.zyx.tw 撤銷 passkey 不會結束擁有者的 Apple 登入，刪掉那一列才會。

## 資料來源

- 地圖圖磚：OpenFreeMap，© OpenMapTiles，資料 © OpenStreetMap 貢獻者。
- 步行：FOSSGIS 的 OSRM 步行伺服器(routing.openstreetmap.de)，每秒最多 1 次請求，快取 30 天。
- 車站與出口：OpenStreetMap，由 `scripts/build-stations.ts` 建成 `lib/data/stations-jp.json`(步驟寫在它的開頭)。資料 © OpenStreetMap 貢獻者，ODbL。
- 東京鐵路運行狀態：ODPT 列車資訊，使用 mkuran.pl 的 GTFS-Realtime 警示 feed，Transitous 也讀同一份。
- 時刻表：Transitous(transitous.org，來源見 transitous.org/sources)，每秒最多 1 次請求，快取 1 天。時間是時刻表資料，不是即時資訊。

這些都是社群服務：lib/server/routing.ts 在 User-Agent 標明這個 app，並為每個主機的請求排隊。

## 其他

給 AI agent 的結構化資訊與開發說明在[英文版](README.md#for-ai-agents)。

## 授權

[MIT](LICENSE)。地圖與交通資料維持「資料來源」列出的授權。
