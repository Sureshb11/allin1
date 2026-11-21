# Cricket feature gap list — Local Legends vs CricHeroes

*Compiled 2026-11-20 from CricHeroes' **public** material only — their App Store
listing, website and blog/help snippets. Nothing was decompiled or scraped. Their
claims are marketing; their internals are unknown. Local Legends status comes from
reading this codebase.*

**Status key:** ✅ have it · 🟡 partly / weaker · ❌ missing · ⚠️ looks real but isn't

---

## Scoring

| Feature | Local Legends | Notes |
|---|---|---|
| Ball-by-ball live scoring, followers watch live | ✅ | `ScoringScreen`, live scorecard polling |
| Undo, extras (WD/NB/B/LB), penalty runs, retire, short run, dropped catch | ✅ | Tested live 2026-11-20 |
| Transfer scorer mid-match | ✅ | |
| Offline-safe scoring | ✅ | `clientEventId` idempotency on the ball endpoint |
| Ball-by-ball commentary | ✅ | Commentary tab |
| Super Over | ✅ | **Built 2026-11-20.** A tied chase offers a Super Over (1 over, 2 wickets, repeatable). Its runs count towards the result only — not careers, team totals, NRR or MVP |
| Rain-revised targets | ✅ | **Built 2026-11-21** — D/L **Standard Edition** (the ICC-published table; reproduces every worked example in ICC Appendix 6): cut overs mid-innings, end an innings for rain, auto target for the chase, auto par if the chase is called off, results tagged "(D/L)". Optional manual override from the official ICC DLS calculator → "(DLS)". The Stern/Professional edition stays out: ICC licenses it to Members only. **Get ICC's written OK on the published table before launch** |
| Match notes (reason for penalty, etc.) | ❌ | |

## Stats & insights

| Feature | Local Legends | Notes |
|---|---|---|
| International-style scorecard + share as image | ✅ | `ScorecardScreen` → WhatsApp share |
| Wagon wheel / shot zones | ✅ | Ball Intelligence |
| Worm (run-rate) graph | ✅ | Scorecard tab |
| Manhattan (runs-per-over bars) | ✅ | **Built 2026-11-21** — Scorecard tab, both innings paired, a dot per wicket |
| Partnerships | 🟡 | Live partnership row; no partnership chart |
| MVP + Man of the Match / Best awards | ✅ | Adapted from CricHeroes' *published* algorithm (credited in `mvp.js`) |
| Player insights (form, strengths) | ✅ | My Performance, Match Insights, Ball Lab |
| Badges & career awards | ✅ | |
| City / state leaderboards | ✅ | **Built 2026-11-21** — Rankings chips: Everywhere, your city, your state, the busiest places. Location = the player's profile (district first), else their team's city. Most rows have no location yet, so boards stay thin until people fill it in |
| Team rankings | ✅ | Rankings pill |
| Scorer leaderboard | ✅ | **Built 2026-11-21** — Explore → Scorer board: ranked by matches scored, with balls recorded, % of field wickets with the fielder named, % of balls with a shot mapped. No composite "quality score" — the two percentages are shown as they are |

## Tournaments

| Feature | Local Legends | Notes |
|---|---|---|
| Create tournament, team join requests, organiser tools | ✅ | |
| Points table + NRR + tie-breakers | ✅ | `lib/standings.js` |
| Auto-schedule fixtures, phases/groups | ✅ | `POST /:id/auto-schedule`, phases |
| Tournament leaderboard / stats | ✅ | |
| Boundary tracker | ✅ | **Built 2026-11-21** — tournament Leaderboard tab: 4s/6s totals, each side's split, most-sixes / most-fours leaders |
| Shareable match & tournament links | ✅ | **Built 2026-11-21** — `/m/<id>` and `/t/<id>` public pages (scorecard / table, results, fixtures; live pages refresh) with "Open in Local Legends" via `locallegends://`. Not yet: https links that open the app directly (needs Universal Links / App Links — an Apple Team ID and the release signing key) and store badges for people without the app |

## Streaming & video

| Feature | Local Legends | Notes |
|---|---|---|
| **Live stream from phone / OBS with score overlay** | ✅ / 🟡 | OBS streaming with the overlay, and (2026-11-21) streaming from the phone itself — camera → the scorer's YouTube/Facebook over RTMPS with the score burned in. iOS checked on the simulator against a local RTMP test ingest; Android written but not yet built; neither tried on a real phone to YouTube yet |
| **AI match highlights** | ❌ | Depends on streaming/video capture |
| Video Analysis | ❌ | Was fake (random numbers, no real upload). **Fixed 2026-11-20:** now an honest "coming soon" page linking to the real shot analysis; the backend no longer invents results |

## Community & services

| Feature | Local Legends | Notes |
|---|---|---|
| Find players / teams / opponents ("Looking for") | ✅ | Scout |
| Umpires, scorers, commentators directory | ✅ / 🟡 | Umpires screen; scorers/commentators only as Scout categories |
| Grounds + booking | ✅ | CricHeroes lists grounds; we also book |
| Coaching / academies | 🟡 | Coaching exists; no academy pages |
| Feed, follow, chat | ✅ | |
| Quizzes | ✅ | |
| Polls in the feed | ✅ | **Built 2026-11-21** — composer poll button: question + 2–6 answers, single or multi-pick; results visible, tap again to take a vote back. Votes share chat polls' logic (`lib/pollVotes.js`) |
| Store / marketplace | ✅ | Peer marketplace (CricHeroes runs a branded store) |
| **Voice search** | ❌ | Low value |
| **Official associations' matches** | ❌ | A partnerships question, not code |
| Premium subscription | 🟡 | Screen exists; no payments wired |

## Where Local Legends is already ahead

- **19 sports in one app**, each with its own themed feed — CricHeroes is cricket-only.
- **Historical stats upload** — bring your pre-app career in.
- **Ground booking**, not just a ground directory.
- **Peer marketplace** for second-hand gear.

---

## Recommended order

Ranked by value to grassroots cricketers against effort (S ≈ days, M ≈ 1–2 weeks, L ≈ month+).

| # | Build | Why | Effort |
|---|---|---|---|
| 1 | ~~**Make Video Analysis honest**~~ — **done 2026-11-20** | It showed invented numbers as real analysis | S |
| 2 | ~~**Super Over in the scorer**~~ — **done 2026-11-20** (backend part takes effect on deploy) | Ties happen in local cricket | M |
| 3 | ~~**Manhattan chart**~~ — **done 2026-11-21** | | S |
| 4 | ~~**Tournament boundary tracker**~~ — **done 2026-11-21** (per-side split from the backend takes effect on deploy) | Small, visible, organisers love it | S |
| 5 | ~~**City/state leaderboard filter**~~ — **done 2026-11-21** (cleaned locations from the backend take effect on deploy) | "Best batter in Chennai" is the hook that makes local players care | M |
| 6 | ~~**Shareable match & tournament links**~~ — **done 2026-11-21** (pages go live on deploy; the app needs a native rebuild for the scheme) | Every shared scorecard becomes a way in for people without the app — the main growth loop | M |
| 7 | ~~**DLS revised targets**~~ — **done 2026-11-21** as D/L Standard Edition (3 Inning columns applied to Neon; API on deploy; ICC OK on the table still needed) | Rain is common; needs the DLS resource table — **check its licensing first** (the full ICC Professional Edition is proprietary) | M–L |
| 8 | ~~**Polls in the feed**~~ — **done 2026-11-21** (migration `post_polls` applied to Neon; API takes effect on deploy) | Cheap engagement | S–M |
| 9 | ~~**Scorer leaderboard**~~ — **done 2026-11-21** (API takes effect on deploy) | Rewards the people who do the scoring work | M |
| 10 | **Payments** — **built 2026-11-21, not yet live**: tournament entry fees go to the organiser and ground booking fees to the ground owner, both through Razorpay Route. Migration `route_payments` applied to Neon 2026-11-21. Before launch: add the Razorpay keys, have Route enabled on the account, and deploy the API. Pro subscriptions are still not charged; on iOS they would need Apple in-app purchase. | Business decision first: what's paid, which store billing | L |
| 11 | ~~**Live streaming with score overlay**~~ — **done 2026-11-21** as bring-your-own streaming: the scorer adds their YouTube/Facebook link (Watch live in the app and on the share page), and OBS loads the score overlay at `/overlay/<matchId>`. Migration `match_stream_url` applied; the API change goes live on deploy. Phone streaming added 2026-11-21 (`GoLiveScreen`, needs a native rebuild; still to be tried on a real phone to YouTube). AI highlights are still open. | CricHeroes' biggest differentiator, and the biggest build by far | L |

**Where `modern-web-guidance` becomes useful:** items 6 and 11 both need a small web
surface (a public scorecard page, an OBS browser-source overlay). If we build those,
that guide set is the right reference for them; it still doesn't apply to the React
Native app itself.

## Sources

- CricHeroes on the App Store — https://apps.apple.com/us/app/cricheroes-cricket-scoring-app/id1222844050
- CricHeroes website — https://www.cricheroes.com/
- CricHeroes blog / FAQ (super over, DLS, penalty runs mentions) — https://blog.cricheroes.com/ , https://cricheroes.com/faq
- Slashdot product description — https://slashdot.org/software/p/CricHeroes/
