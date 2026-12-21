# Changelog

## [0.1.0](https://github.com/zyx-tw/trip/compare/v0.0.1...v0.1.0) (2026-12-21)


### ⚠ BREAKING CHANGES

* confirm is no longer the trip id or the number of places; it is the code a dry run returns.
* delete_trip, delete_places and set_trip_members need confirm, and extra arguments are refused.

### Features

* a warning on a place, and a yakiniku category ([#64](https://github.com/zyx-tw/trip/issues/64)) ([9ca6308](https://github.com/zyx-tw/trip/commit/9ca6308754f6742093483ceb4d9c5c0252e9b915)), closes [#63](https://github.com/zyx-tw/trip/issues/63)
* confirm deletes with a dry run and a confirm code, the same shape as portal ([#75](https://github.com/zyx-tw/trip/issues/75)) ([e4e7e46](https://github.com/zyx-tw/trip/commit/e4e7e46498b624468e310a8d219bb818dde2d458))
* **layout:** the zyx.tw frame standard from ui.zyx.tw ([#72](https://github.com/zyx-tw/trip/issues/72)) ([a10beaa](https://github.com/zyx-tw/trip/commit/a10beaa29c51394c87eaf63bb01ee44373aaf64b))
* serve MCP 2026-07-28 next to 2025, confirm deletes, align tools with the MCP standard ([#74](https://github.com/zyx-tw/trip/issues/74)) ([9707f15](https://github.com/zyx-tw/trip/commit/9707f15832486558e5307519188368ef1ccf8b78))


### Bug fixes

* **corners:** keep the top corners fixed over a solid band on pages that scroll ([#69](https://github.com/zyx-tw/trip/issues/69)) ([e323904](https://github.com/zyx-tw/trip/commit/e3239049cebddef82a015e3b08f7f200776e648d))
* **corners:** scroll the corners away instead of a fixed edge fade ([#67](https://github.com/zyx-tw/trip/issues/67)) ([0a958b8](https://github.com/zyx-tw/trip/commit/0a958b894700fdd2b76679314dd2cfbff58fe503))
* **deps:** upgrade next to 16.5.3 ([#71](https://github.com/zyx-tw/trip/issues/71)) ([e9bdaf1](https://github.com/zyx-tw/trip/commit/e9bdaf124d184ebc6157b80e52ecb96cf7528176))
* **layout:** theme-color is the page background ([#73](https://github.com/zyx-tw/trip/issues/73)) ([2319915](https://github.com/zyx-tw/trip/commit/23199154c99a827d627466f02f6ddc78b675a810))

## [0.0.1](https://github.com/zyx-tw/trip/compare/v0.0.1...v0.0.1) (2026-12-10)


### Features

* a person deletes their own account from the app ([#53](https://github.com/zyx-tw/trip/issues/53)) ([351909e](https://github.com/zyx-tw/trip/commit/351909e8b85b78b1ad4be0eec16c59632aa1d29b))
* a share inbox that turns posts into saved places ([#29](https://github.com/zyx-tw/trip/issues/29)) ([c296f58](https://github.com/zyx-tw/trip/commit/c296f582c767f7462adfaeca54bfd4eb702dedeb))
* airport category, and the trip's note under its dates ([#11](https://github.com/zyx-tw/trip/issues/11)) ([7d8f53d](https://github.com/zyx-tw/trip/commit/7d8f53d8f4f72c33bbf818cdcfd0e4a3206a0038))
* an emoji per dish for food, sweets and bars ([#43](https://github.com/zyx-tw/trip/issues/43)) ([992f256](https://github.com/zyx-tw/trip/commit/992f256af9d4791e7a3dcc3266b4c2d4703710c7))
* bare emoji pins, one search box, a flat list on a blurred panel ([#5](https://github.com/zyx-tw/trip/issues/5)) ([1b2c6de](https://github.com/zyx-tw/trip/commit/1b2c6defb648dffa689ca8036e2b8e6ccf3d4e55))
* departures from a chosen day and time ([#23](https://github.com/zyx-tw/trip/issues/23)) ([0609cac](https://github.com/zyx-tw/trip/commit/0609cac2f4f8074c9fef73f920764dbf60eda46c))
* each person's own plan and shared saved places ([#44](https://github.com/zyx-tw/trip/issues/44)) ([c25cc46](https://github.com/zyx-tw/trip/commit/c25cc46764aa7197dcdc28a27fc0024cd79be1f4))
* framed panel, rows that open with pictures, animated selection ([#7](https://github.com/zyx-tw/trip/issues/7)) ([afb0d37](https://github.com/zyx-tw/trip/commit/afb0d37d42b2fd4dfe0a0a45d9954cb6cd045c5d))
* full-screen map with the trip in a panel, business-page links only ([#3](https://github.com/zyx-tw/trip/issues/3)) ([870abee](https://github.com/zyx-tw/trip/commit/870abeea141357507f011583a29d294fc17146a0))
* full-width photos and other pages about a place ([#8](https://github.com/zyx-tw/trip/issues/8)) ([7aac5b0](https://github.com/zyx-tw/trip/commit/7aac5b05d7c81f430f7aafd116652427dde5019f))
* **inbox:** read the Google Maps lists and places a post links to ([#39](https://github.com/zyx-tw/trip/issues/39)) ([9820d4c](https://github.com/zyx-tw/trip/commit/9820d4cba47e53ed8799a41eae017331fb3302f6))
* initial commit ([14d264c](https://github.com/zyx-tw/trip/commit/14d264cd877eb10bc3c1818c15bbf02df3c5eac1))
* next trips, line status and station departures ([#21](https://github.com/zyx-tw/trip/issues/21)) ([05833ee](https://github.com/zyx-tw/trip/commit/05833ee956fb938d70ac81952f434c535cd00a2d))
* notes in a small Markdown subset ([#24](https://github.com/zyx-tw/trip/issues/24)) ([6a45392](https://github.com/zyx-tw/trip/commit/6a45392c9035705b0f9077781c3821184644fdfe))
* one worldwide saved collection per person ([#32](https://github.com/zyx-tw/trip/issues/32)) ([47c7b7a](https://github.com/zyx-tw/trip/commit/47c7b7a1357af6d6a78f324e2ee0b43a11428470))
* park, museum, bar, onsen and toilet categories ([#40](https://github.com/zyx-tw/trip/issues/40)) ([fc83230](https://github.com/zyx-tw/trip/commit/fc8323082c922f1b3f8ef2fec6c7c143059afa63))
* phone places as a looping card row, map controls above it ([#15](https://github.com/zyx-tw/trip/issues/15)) ([ce9eba0](https://github.com/zyx-tw/trip/commit/ce9eba0f23cd74bfb0d47d6786c9caf53fc2f579))
* photos load blurred first, then sharp, and are fetched ahead ([#10](https://github.com/zyx-tw/trip/issues/10)) ([704a478](https://github.com/zyx-tw/trip/commit/704a47876635caa0148d6ae0b5ca06eb9a2856bb))
* read_post and find_place for shared posts ([#27](https://github.com/zyx-tw/trip/issues/27)) ([9e858d4](https://github.com/zyx-tw/trip/commit/9e858d4c280cfc5e5a0751bb7668303c07b9915d))
* rename a trip, and work out its legs before anyone asks ([#6](https://github.com/zyx-tw/trip/issues/6)) ([ad7671b](https://github.com/zyx-tw/trip/commit/ad7671b946441d84dd86edc2214fbb5540c09e1f))
* routes from and back to the night's stay ([#12](https://github.com/zyx-tw/trip/issues/12)) ([27abc9b](https://github.com/zyx-tw/trip/commit/27abc9bedbee902fddf4f073015bd9dbc3e974ba))
* search, category filter and grouping; emoji pins; breadcrumb ([#4](https://github.com/zyx-tw/trip/issues/4)) ([fef2bee](https://github.com/zyx-tw/trip/commit/fef2beef5388452ee0ce3fbb85b73279935dee80))
* shared places get the business's own photos, site, hours and rating ([#35](https://github.com/zyx-tw/trip/issues/35)) ([ad40623](https://github.com/zyx-tw/trip/commit/ad406233dde9f8e5fad09c35e6efa5e7ab8a71fd))
* shared places take the post's pictures as photos ([#34](https://github.com/zyx-tw/trip/issues/34)) ([5d29b24](https://github.com/zyx-tw/trip/commit/5d29b24a3870d06f100656a0940bc4bb8bb3a16a))
* sign in with Apple in the trip app ([#48](https://github.com/zyx-tw/trip/issues/48)) ([a70d93d](https://github.com/zyx-tw/trip/commit/a70d93d30b7b3e2711334292233bb2252844ffea))
* sign the zyx app in with a one-time code and PKCE ([#31](https://github.com/zyx-tw/trip/issues/31)) ([55463fd](https://github.com/zyx-tw/trip/commit/55463fdc0f9522d6851590d15b3f9dd867b609ac))
* stations, exits and routes API with read-only token ([#19](https://github.com/zyx-tw/trip/issues/19)) ([7ba2ecd](https://github.com/zyx-tw/trip/commit/7ba2ecd6f45fa39b96afef57030e180e48b25874))
* the owner may sign in with an Apple ID linked by hand ([#52](https://github.com/zyx-tw/trip/issues/52)) ([1944986](https://github.com/zyx-tw/trip/commit/1944986346e8663e65de581c8d3fb9950614745c))
* Threads follow-ups and Google and Apple business lookups ([#28](https://github.com/zyx-tw/trip/issues/28)) ([4a2047a](https://github.com/zyx-tw/trip/commit/4a2047a102d1a4ec362efc2e6a63c627ea0a17b5))
* trip maps with MCP editing and live pages ([#1](https://github.com/zyx-tw/trip/issues/1)) ([369b908](https://github.com/zyx-tw/trip/commit/369b9085ce43ff0bc69135ee213b25a4d451350b))
* trip members and attendees ([#26](https://github.com/zyx-tw/trip/issues/26)) ([3496c0c](https://github.com/zyx-tw/trip/commit/3496c0cffa0a608595c803bdf40d738b4af3aaee))
* trip.zyx.tw introduces the app, with its own privacy and terms ([#54](https://github.com/zyx-tw/trip/issues/54)) ([a1bea55](https://github.com/zyx-tw/trip/commit/a1bea55be41272030a9685bd5b2f13f320bddeb9))
* trips that cover an area instead of dates ([#41](https://github.com/zyx-tw/trip/issues/41)) ([c16fbb8](https://github.com/zyx-tw/trip/commit/c16fbb8249a6e2b63cc4b4687a892daf754fa14e))
* use the shared zyx.tw icon ([#13](https://github.com/zyx-tw/trip/issues/13)) ([7567e46](https://github.com/zyx-tw/trip/commit/7567e469f610d3d3de62b5979c2363a60657bb6b))
* walks and trains between the places of a day ([#2](https://github.com/zyx-tw/trip/issues/2)) ([3611819](https://github.com/zyx-tw/trip/commit/3611819fe3eb8c5a871dc3d94b7dae5c8d40289e))


### Bug fixes

* breadcrumb, current corners, the zyx.tw 404 and a light app-link page ([#57](https://github.com/zyx-tw/trip/issues/57)) ([cc4d551](https://github.com/zyx-tw/trip/commit/cc4d55189269c3c942825119ccb6bbb164db0bdf))
* drop departures named by a bare train number ([#22](https://github.com/zyx-tw/trip/issues/22)) ([2ae3b24](https://github.com/zyx-tw/trip/commit/2ae3b24489667f49863a53c80801ccebe5024236))
* drop the tips on the legal links ([#18](https://github.com/zyx-tw/trip/issues/18)) ([f19d06c](https://github.com/zyx-tw/trip/commit/f19d06ca94e04214153d8c1d8112c47547a76c0d))
* find a place by the area its post names; cache the inbox instructions ([#36](https://github.com/zyx-tw/trip/issues/36)) ([143f1bb](https://github.com/zyx-tw/trip/commit/143f1bb72dffd56552233340b27e8883dbc61d05))
* let a touch swipe scroll the place cards ([#16](https://github.com/zyx-tw/trip/issues/16)) ([23a1363](https://github.com/zyx-tw/trip/commit/23a13633e8c4e589c712a31a8bdf9a75365efe01))
* pages may link to an http-only shop site ([#9](https://github.com/zyx-tw/trip/issues/9)) ([8579cec](https://github.com/zyx-tw/trip/commit/8579cecc721b5388258e816edef2f71aae451a0c))
* resume cut-off shares from the server, not from inbox reads ([#37](https://github.com/zyx-tw/trip/issues/37)) ([bcaa734](https://github.com/zyx-tw/trip/commit/bcaa7342891fd96ab7387778989f1a17c2be19d5))
* **theme:** whiter page background ([#55](https://github.com/zyx-tw/trip/issues/55)) ([23740ef](https://github.com/zyx-tw/trip/commit/23740efa2e4bf71d3383449d60bf6e3216577b57))


### Continuous integration

* align with the house repo standard ([#58](https://github.com/zyx-tw/trip/issues/58)) ([9c9024a](https://github.com/zyx-tw/trip/commit/9c9024a4f22b43f2636d8ef6f80365cd2d944fb3))
