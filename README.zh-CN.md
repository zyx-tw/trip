<!-- 翻译自 README.md(2026-12-11 版)。只翻 "For AI agents" 以上的章节，英文版更新时一起改。 -->

<div align="center">

<h1>trip</h1>

<p><strong>trip.zyx.tw 的旅行地图：每天的地点、地图链接与交通，由 agent 编辑。</strong></p>

[![CI](https://img.shields.io/github/actions/workflow/status/zyx-tw/trip/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/zyx-tw/trip/actions)
[![Live](https://img.shields.io/badge/live-trip.zyx.tw-000000?style=flat-square)](https://trip.zyx.tw)
[![License](https://img.shields.io/github/license/zyx-tw/trip?style=flat-square)](LICENSE)

[English](README.md) | [繁體中文](README.zh-TW.md) | **简体中文**

</div>

每趟旅行分成几天，每天有依序排好的地点，每个地点都能用当地人常用的地图 app 打开。agent 透过 MCP 添加、修改与删除地点，开着的页面会立刻更新。

## 功能

- **画出旅程**：地图上的地点，每天一种图钉颜色，下方列出每一天。
- **每个地点两个名字**：当地语言的正式名称，加上繁体中文名称。
- **哪里都能打开**：每个地点都有 Google Maps 与 Apple Maps 链接，以及前往的大众运输路线。
- **串起一整天**：两个地点之间的步行(时间、距离、地图上的路径)。超过 1.5 km 时，改给要搭的火车或公车。
- **和人分享**：拥有者看得到所有旅程，成员只能读自己的旅程。地点可以指定谁会去(`attendees`)，空白代表所有人。

## 快速开始

打开 [trip.zyx.tw](https://trip.zyx.tw)。

在本机运行：

```sh
bun install
TRIP_OPEN_DEV=1 TRIP_TOKEN=$(openssl rand -hex 32) bun run dev
```

页面开在 `http://localhost:3000`。`TRIP_OPEN_DEV=1` 会把每个请求当成已登录，正式环境会拒绝它。

## 使用方式

agent 透过 `/mcp` 的 MCP 编辑旅程，使用 bearer token `TRIP_TOKEN`：

| 类别 | 工具 |
|------|------|
| 旅程 | `list_trips`、`get_trip`、`save_trip`、`delete_trip`、`set_trip_members`、`list_people` |
| 地点 | `add_places`、`update_place`、`delete_places`、`find_place` |
| 交通 | `plan_route`、`find_stations`、`station_departures` |
| 贴文 | `read_post`、`share_post`、`list_shares` |

`delete_trip`、`delete_places` 与 `set_trip_members` 要调用 2 次：带 `dry_run: true` 不改任何东西，返回预览和一组确认码；同样的参数加上 `confirm`(那组码，10 分钟内有效)才执行。没带码返回 `confirm_required`，码错或过期返回 `confirm_mismatch`。端点同时支持 MCP 2026-07-28 与 2025 的 `initialize`，并拒绝工具没定义的参数。

app 用 MCP token 或唯读的 `TRIP_READ_TOKEN` 调用 HTTP API。路由清单见[英文版的 Usage](README.md#usage)。

已登录的人与 MCP token(唯读 token 不行)可以把贴文链接或文字 `POST /api/saved/shares`。服务器会读它，把里面的地点加进收藏。`GET /api/saved/shares` 显示收件匣。

## 设置

| 参数 | 作用 | 预设 |
|------|------|------|
| `TRIP_ORIGIN` | app 的公开网址 | `https://trip.zyx.tw` |
| `TRIP_TOKEN` | MCP bearer token，32 字符以上。留空就关闭 MCP | 空 |
| `TRIP_READ_TOKEN` | 只能读取的 token，给 iOS app 用 | 空 |
| `TRIP_GOOGLE_PLACES_KEY` | `find_place` 用的 Google Places API (New) key。没有时改用 OpenStreetMap | 空 |
| `TRIP_APPLE_TEAM_ID`、`TRIP_APPLE_MAPS_KEY_ID`、`TRIP_APPLE_MAPS_KEY` | Apple Maps Server API key。team id 也用于 Apple 登录时指认 app | 空 |
| `TRIP_ANTHROPIC_KEY` | 从分享的贴文挑出地点的 Claude API key。没有时分享都会失败 | 空 |
| `TRIP_VERSION`、`TRIP_BIND`、`TRIP_PORT` | `compose.yaml` 用的映像 tag、绑定地址与 port | `latest`、`127.0.0.1`、`3000` |

## 运作方式

```mermaid
flowchart LR
  A[Agent] -- MCP --> S[Next.js app]
  B[Browser or iOS app] --> S
  S --> D[(SQLite trip.db)]
  S --> O[OSRM walks, Transitous timetables, OpenFreeMap tiles]
```

一个 Next.js app 提供页面、MCP 与 API，旅程存在 SQLite。步行、时刻表与地图图砖来自社区服务。token 与 API key 放在主机的 `.env`。

## 国家

每个国家不同的部分都在 `lib/countries/<code>.ts`：地图 app 与它们的链接。添加国家只要一个文件，再在 `lib/countries/index.ts` 加一行。

## 登录

拥有者用 passkey 透过 auth.zyx.tw 登录。其他人用 Apple ID 登录 trip app(`/api/app/apple`)。新的 Apple ID 会成为新的人，绝不会是拥有者。要让拥有者也能用 Apple 登录，先用 Apple 登录一次且不存任何东西，再在 `/data/trip.db` 把那个 Apple ID 指向拥有者。打开外键时，如果那个人已经存过东西，最后一行会失败，整个 transaction 也一起失败：

```sql
pragma foreign_keys = on;
begin;
update apple_ids set user_id = 'owner' where user_id = '<the new apple- id>';
delete from users where id = '<the new apple- id>';
commit;
```

把 Apple ID 指到别处或删掉那一列，会立刻结束它的登录(`apple_ids` 上的 trigger)。在 auth.zyx.tw 撤销 passkey 不会结束拥有者的 Apple 登录，删掉那一列才会。

## 数据源

- 地图图砖：OpenFreeMap，© OpenMapTiles，数据 © OpenStreetMap 贡献者。
- 步行：FOSSGIS 的 OSRM 步行服务器(routing.openstreetmap.de)，每秒最多 1 次请求，缓存 30 天。
- 车站与出口：OpenStreetMap，由 `scripts/build-stations.ts` 建成 `lib/data/stations-jp.json`(步骤写在它的开头)。数据 © OpenStreetMap 贡献者，ODbL。
- 东京铁路运行状态：ODPT 列车信息，使用 mkuran.pl 的 GTFS-Realtime 警示 feed，Transitous 也读同一份。
- 时刻表：Transitous(transitous.org，来源见 transitous.org/sources)，每秒最多 1 次请求，缓存 1 天。时间是时刻表数据，不是实时信息。

这些都是社区服务：lib/server/routing.ts 在 User-Agent 标明这个 app，并为每个主机的请求排队。

## 其他

给 AI agent 的结构化信息与开发说明在[英文版](README.md#for-ai-agents)。

## 授权

[MIT](LICENSE)。地图与交通数据维持「数据源」列出的授权。
