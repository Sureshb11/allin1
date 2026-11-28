# Local Legends — Project Guide

Multi-sport scoring & community app. A player picks a sport ("Choose Your Arena"
honeycomb picker), lands on an Instagram-style cricket feed, and can score live
matches. This repo is a **monorepo** with two top-level apps.

```
allin1-local/
├── frontend/        React Native 0.88 mobile app (Android + iOS)
├── backend/         Node + Express + Prisma API server
├── design_handoff_arena/   Design references (HTML/React prototypes — not shipped)
├── CLAUDE.md        ← you are here
└── README.md
```

> Historical note: the project was formerly named `allin1`. It has been renamed to
> **Local Legends** (`com.local.legends`, JS app key `LocalLegends`,
> npm `local-legends`). The top-level folder is still `allin1-local` — renaming it
> needs `sudo` (the parent `/Volumes/BSB` is root-owned). Gradle paths are now
> folder-independent, so renaming is a single command with no follow-up edits:
>
> ```bash
> # stop Metro + close the editor first
> sudo mv /Volumes/BSB/allin1-local /Volumes/BSB/local-legends
> # then reopen at the new path and: cd frontend && npm start --reset-cache
> ```

---

## frontend/ — React Native app

RN **0.88.0** (New Architecture only, React 19.3), React Navigation **7** (stack + bottom tabs), `react-native-svg`,
`react-native-vector-icons` (MaterialCommunityIcons), AsyncStorage.

```
frontend/
├── App.js                  Root navigator (Auth → SportPicker → SportSetup → MainApp)
├── index.js                AppRegistry.registerComponent('LocalLegends', …)
├── src/
│   ├── navigation/         AuthNavigator, AppNavigator (HomeStack + tabs)
│   ├── screens/            SHARED screens (SportPickerScreen, CricketFeedScreen, HomeScreen, …)
│   ├── sports/             Per-sport config registry (see "Sports module" below)
│   ├── components/         Shared UI (SportIcon, Header, SimpleSidebar, Skeleton)
│   ├── theme/              Colors / Typography / Spacing / Radius / Shadows (+ scoringTokens)
│   ├── services/           LegendsApi (multi-sport API client → backend :4000)
│   ├── utils/              selectedSport singleton, helpers
│   └── config/             apiConfig
├── android/                Native Android (package com.local.legends)
└── ios/                    Native iOS (Xcode project still named "allin1")
```

### Key flows
- **Sport picker** — `src/screens/SportPickerScreen.js`: Apple-Watch honeycomb with
  pan + inertia + fisheye. Tap a disc to centre/select it; **START** enters the sport.
  Custom SVG glyphs in `src/components/SportIcon.js`.
- **Cricket landing** — `src/screens/CricketFeedScreen.js`: "From Your Circle"
  horizontal match rail + Instagram-style player feed (like / comment / share).
  Registered as the **initial route of `HomeStack`** in `src/navigation/AppNavigator.js`.
  The `Home` route (`HomeScreen`) is not a leftover: it is the dock's Cricket / My-Sport tab
  (`MyCricketStack` opens on it), with its Matches / Teams / Tournaments segments.
- **Design system** — dark "Kinetic Athlete" palette: bg `#0f131f`, surfaces
  `#171b28`/`#262a37`, accent lime `#abd600`, text `#dfe2f3`/`#8d90a2`. The Arena
  picker uses a brighter lime `#c4f82a`.

### Sports module (`src/sports/`) — one app, 19 sports
All per-sport config lives under `src/sports/`, so shared screens stay generic and
adding a sport doesn't mean editing six screens.
- `index.js` — registry: `getSport(id)`, `listSports()`, `sportMeta(id)`. Each sport is
  a folder `src/sports/<id>/index.js` calling `defineSport({...})` (meta: name, icon,
  tag, color, accent; plus a `custom: { homeRoute }` for sports with dedicated screens).
- Data-table domains are kept in one file each (they share design tokens / helpers, so
  splitting per-folder added risk with no gain): `scoring.js` (`getScoringConfig`),
  `dashboard.js` (`SPORTS` + `getDashboard`), `find.js` (`getFind`), `start.js`
  (`getStartFormat`), `tournament.js` (`getTournamentConfig`). Consumer screens read
  these via the getters (e.g. `SportScoringScreen` → `getScoringConfig(sport)`).
  There was a `formats.js` too; nothing ever imported its `getFormats` — the setup
  screen it was written for had been removed — so it is gone. Match formats come
  from `start.js`.
- Sport-specific **screens** live with their sport, e.g. `src/sports/rummy/screens/`.
- **Landing feed** — every match sport shares ONE themed template,
  `src/screens/SportFeedScreen.js` (featured live match + results rail + quick actions +
  community). It renders the *selected* sport, themed from the registry: `feed.accent`
  (else `getScoringConfig(id).color`), `feed.scoreUnit`, `feed.copy`. So each sport has
  its own distinct feed via ~10 lines of `feed:{}` config — no per-sport feed file.
  Cricket keeps its bespoke `src/screens/CricketFeedScreen.js`; rummy uses its custom
  game flow. Routing: `AppNavigator` sends `cricket → CricketFeed`, everything else →
  `SportFeed`. Match detail for event sports = shared `MatchStatsScreen`.

**Adding a sport:** add `src/sports/<id>/index.js` (+ register it in `sports/index.js` and
the picker). It gets a themed feed automatically; add an optional `feed:{}` block to
customise colour/copy, and a `scoring.js`/`start.js`/etc. entry only where it needs
custom behaviour (otherwise it falls back to the generic/cricket default). Individual
(1v1) sports set `individual: true` + `competitorLabel: 'Player'`. Sport-specific API
routes go in `backend/src/routes/sports/` (e.g. `rummy.js`), mounted in `backend/src/index.js`.

### Run (from `frontend/`)
```bash
npm start                 # Metro bundler (add --reset-cache if stale)
npm run android           # build + install + launch on device/emulator
npm run ios
npm run build:android     # release APK (cd android && ./gradlew assembleRelease)
```
Naming touch-points if you ever rename again: `index.js` (`registerComponent`),
`android/app/src/main/java/com/local/legends/MainActivity.kt` (`getMainComponentName`),
`ios/allin1/AppDelegate.mm` (`startReactNativeWithModuleName:`) — all must share the same JS app key.
iOS uses the UIScene lifecycle (iOS 27 won't launch an SDK-27 app without it): `SceneDelegate` in
`ios/allin1/AppDelegate.mm` owns an `RCTReactNativeFactory` (RN 0.88's own template does the same in Swift), starts
React Native when the scene connects and passes `locallegends://` links on via `RCTLinkingManager scene:`.
The simulator runs iOS 26.3, which doesn't enforce this — check launch-level changes on a real phone.
Android builds don't need the BSB drive: `gradlew` / `settings.gradle` use its Node and Gradle cache only when it's
mounted, else Homebrew or `/usr/local` Node and `~/.gradle`. The SDK is in `~/Library/Android/sdk` (compileSdk 37,
targetSdk 36, build-tools 37.0.0, NDK 27.1.12297006 — Gradle fetches missing ones); Gradle 9.4.1, AGP 9, Kotlin 2.2.
With no system Java, run Gradle with `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`.
The Gradle wrapper's own download (a GitHub redirect) can time out from Java; fetching the zip with curl into
`~/.gradle/wrapper/dists/gradle-9.4.1-bin/<hash>/` (plus a `.ok` marker) works around it.
What changed in the 0.75 → 0.88 upgrade, and what wasn't verified: `docs/RN-0.88-UPGRADE.md`.
The embedded `android/app/src/main/assets/index.android.bundle` only matters for
release builds; regenerate with `react-native bundle …` after JS changes.

---

## backend/ — API server

Node + Express + **Prisma** ORM. Auth uses phone + OTP (test OTP `1234`). Serves
on **:4000**; the app's `LegendsApi` client targets this. In dev,
`src/config/apiConfig.js` points to the local backend (Android emulator:
http://10.0.2.2:4000, iOS sim: http://localhost:4000).

> **There is no local database.** The API deploys to **Vercel** and the Postgres
> is **Neon** — `DATABASE_URL` in `backend/.env` points at it, so `npm run dev`
> on your machine reads and writes the same database as production. The
> `docker-compose.yml` / `npm run db:up` scripts are left over from before that
> and start a Postgres nothing is configured to use.

```
backend/
├── src/{index.js,routes,lib}
├── prisma/                 schema + migrations + seed
└── .env                    Neon connection / secrets (git-ignored)
```

### Run (from `backend/`)
```bash
npm run dev               # nodemon dev server on :4000, against Neon
npm run dev:test          # same server against a Neon BRANCH (backend/.env.test) — safe to tap anything
npx prisma generate       # after a schema edit
npx prisma migrate status # what's applied vs pending on Neon
```

**Testing write flows:** `npm run dev:test` runs the API against a Neon branch named in
`backend/.env.test` (`TEST_DATABASE_URL=` the branch's pooled string; setup steps at the top of
`scripts/dev-test.js`), then set `DEV_USES_LOCAL_BACKEND = true` in `frontend/src/config/apiConfig.js`.
It refuses to start if that URL is production's server, overrides every DB variable (Prisma reads
`POSTGRES_PRISMA_URL`, not `DATABASE_URL`) and turns device push off — the copy holds real users'
push tokens. Uploads still go to the shared Vercel Blob store.

**Migrations are not applied by the Vercel build** — it only runs
`prisma generate`. A schema change reaches Neon only when someone runs
`npx prisma migrate deploy` from `backend/`, and that hits the live database, so
it's a deliberate manual step. Apply it *before* pushing code that queries the
new columns, or the deployed API 500s until it lands.

Last applied: `20261127120000_clubs_members_teams` (Clubs, `docs/CLUBS.md`) on 2026-11-27, after `20261125120000_user_badge_unique`.
Neon's `_prisma_migrations` also lists ~30 older migrations that the repo's folder no longer has (history
was condensed); `migrate status` reports them as "not found locally", which is expected. `migrate deploy`
still applies only the new ones.

---

## Conventions
- **Screen headers are standard.** Pushed screens use `src/components/ScreenHeader.js`
  (back arrow 22pt, 20pt/800 title, optional subtitle + `right` slot, safe-area aware).
  Screens with `headerShown: true` get it automatically via HomeStack's
  `screenOptions.header` — set `headerTitle`, `headerSubtitle`, `headerRight`
  (use `HeaderAction` for pills/icon buttons). Never draw a second title block under
  it, and never pad a header with a fixed `paddingTop` — the component owns the inset.
  Signature screens (auth, SportPicker, Profile, live Scoring/Scorecard,
  TournamentDetail, Chat, Pavilion) keep their bespoke heroes on purpose.
- Empty and loading states use `src/components/EmptyState.js`: `<EmptyState icon title subtitle action? compact? />`
  (use `compact` inside cards).
  - **A list loads with placeholders shaped like its rows, not a spinner:** `<Skeleton.List rows? card? avatar? />`
    from `components/ui`. Use `card` for card lists; `avatar={0}` drops the circle. Render it as the list's
    `ListEmptyComponent` while loading, or as the screen body.
  - `<LoadingState label? />` is for full-screen loads that aren't lists.
  - A screen that hides the stack header keeps `<ScreenHeader/>` above its loading state, so there's always a way
    back.
  - A list has three states before rows: loading (`Skeleton.List`), failed (`cloud-off-outline` + Try again)
    and empty. Never let "No … yet" show while it's still loading.
- A failed load is not an empty list. `LegendsApi` list getters return `{ success: false, error, data: [] }`
  on failure (they used to say success with `[]`), so check `success` and show
  `<EmptyState icon="cloud-off-outline" title="Couldn't load …" action={{ label: 'Try again', … }} />`
  rather than the "No … yet" copy. Keep rows already on screen when a refetch fails.
- **Accessibility.**
  - Every icon-only button has an `accessibilityLabel`, plus `accessibilityState` for toggles (liked, favourite).
    `ui:guard` fails a new one without; `ux:audit` counts what's left (0 as of 24 Nov 2026).
  - Small icon buttons get `hitSlop={8}` (or use `IconButton`, which sizes itself to 44pt).
  - Every touchable has an `accessibilityRole`: "button", "tab" + `selected` in tab rows, "switch" / "checkbox" +
    `checked` for toggles. A sheet container or backdrop that only swallows taps sets `accessible={false}`. A
    touchable is accessible by default, so a sheet inside one used to read as one blob (Explore did). `ui:guard`
    warns on a new touchable with neither (0 of 540 as of 27 Nov 2026).
  - A touchable is one screen-reader element, so don't wrap interactive children in one (a poll inside the post's
    double-tap area hid its answers); set `accessible={false}` when you must.
  - Text scales to at most 1.2× (`index.js`). Check new layouts at the largest Dynamic Type:
    `xcrun simctl ui <udid> content_size accessibility-extra-extra-extra-large`, and `large` to reset.
  - Fixed markers (unread badges) set `allowFontScaling={false}` and size to their content.
- **Remote images use `<AppImage>`** (`components/ui`). It holds its size before the image arrives, shows a
  placeholder until it loads, fades the image in, and shows an icon if it fails.
  - Give it a fixed `ratio`, `autoRatio={[min, max]}` (the photo's own shape, clamped), or a sized `style`.
  - Lists of photos warm the shape cache with `prefetchRatios(uris)` (`utils/imageRatio.js`) when their data
    arrives, so nothing jumps while scrolling.
  - Feed photos clamp between 4:5 and 1.91:1.
- Bundled art: only `ball_layer_green.png` and `ring_layer_green.png` ship, via `require` in `CricketBall/`. The
  other files in `assets/ball/` are unused source art.
- **Names never cut mid-word.**
  - Where the layout can grow, give the Text `numberOfLines={2}`.
  - Where it can't, use `src/utils/names.js`:
    - `fitTeamName(team, maxChars)`: the full name, else the team's `shortName`, else its code;
    - `teamCode(team)`: "QA Test XI A" → "QTXA", the streaming score bar uses the same;
    - `shortPersonName(name, maxChars)`: "Ravichandran Ashwin" → "R. Ashwin".
  - Venues and other free text may still end in "…".
- **Feedback.**
  - A finished action gets a toast. `showToast(msg, 'success')` fires the success haptic itself; errors fire the
    warning haptic.
  - A native `Alert` is only for a real choice: a destructive or committing step (delete, cancel, transfer, end
    match). A notice or an error with one OK button is a toast: `showToast(msg, 'error', 4000, { title })`.
  - Where a step is cheap to reverse, offer `{ action: { label: 'Undo', onPress } }`. The toast stays up 5s, and
    toasts are announced to VoiceOver / TalkBack.
  - The one kept exception: ScoringScreen's "Could not start the second innings", which stops the match.
- Server errors reach users through `LegendsApi.request`, which turns zod's JSON issue list into
  "Title is required" (`readableError`) and fetch failures into plain sentences — toast `res.error` as-is.
- Icon names must exist in the bundled MaterialCommunityIcons (v10.3.0); a missing name draws "?".
  Check with `node -e 'console.log(!!require("react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json")["name"])'`.
- `Pressable` takes a render-function child only when it is the ONLY child — put modals/sheets beside it.
- **A full-screen form uses `<FormScreen footer={<Button … fullWidth />}>`** (`components/ui`).
  - It scrolls, keeps the focused field above the keyboard (iOS, offset by the stack header), and pins the main
    action to the bottom. The pinned action rides up with the keyboard.
  - Put the screen's route in GlassDock's `FULLSCREEN` list so the dock doesn't cover the footer.
  - Field errors go under the field (`TextField error=`), not in a toast.
  - A field inside a bottom sheet passes `inputComponent={BottomSheetTextInput}` to `TextField` / `SearchBar`, so the
    sheet rises with the keyboard. A sheet may open another sheet (Start match → team picker); the root
    `SafeAreaProvider` in `App.js` is what lets the inner one read insets — keep it above `BottomSheetModalProvider`.
  - A flow that spans screens shows where you are with `<Steps steps current>` (`ui/Steps`; `MATCH_STEPS` is
    Create · Toss · Openers · Score for starting a cricket match).
  - A bottom-sheet form with unsaved input sets `enablePanDownToClose={!dirty}` and gives its backdrop
    `pressBehavior="none" onPress={confirm}`, so a swipe or a tap outside can't throw the input away
    (StartMatch, Create Tournament).
- The global font is applied by a react-native patch (`patches/react-native+0.88.0.patch`, Text.js and TextInput.js).
  It adds a *new* style object after the flattened style and never writes into the flattened one: in debug builds
  that can be frozen, and writing into it crashed text fields on re-render. The same patch holds two defaults that
  `index.js` used to set with `defaultProps`, which React 19 ignores on function components: the 1.2× text-scale cap
  (Text, TextInput) and TouchableOpacity's 0.8 press opacity. Edit the patch file and `node_modules` together; check
  with `git apply --check -R --include='*Libraries/*' patches/react-native+0.88.0.patch`.
- React Navigation 7: `navigate()` no longer goes back to a screen already in the stack — it pushes a new one. Pass
  `{ pop: true }` (third argument, or `pop: true` beside a nested `screen`) where going back is meant, as the dock,
  Explore and the header icons do. A navigate from the root ref must name the path (`openFromNotification`).
- Edit/create forms guard against silent data loss with `src/utils/useUnsavedChangesGuard.js`:
  `const { markSaved } = useUnsavedChangesGuard(formState, { ready: loaded })`, and call
  `markSaved()` right before navigating away after a successful save.
- **Filters: at most two visible rows of tabs above content.**
  - Anything past that goes in `<FilterSheet sections=[…]>` behind `<FilterButton count={active}>`, both from
    `components/ui`.
  - The button's count is the number of filters that differ from the default view.
  - Choices apply as they're tapped; the footer reads "Show N …"; Reset returns to the default.
  - Keep a one-line summary of what's applied under the search (e.g. "Ranked by runs in Chennai"). Tapping it
    opens the sheet. Statistics/Rankings is the reference.
- **One create action.** The dock's centre button (cricket ball / "+") opens `src/components/CreateSheet.js` on every
  tab: Start a match, Schedule, Tournament, Team, Post. It only routes: Post → `Feed` with `{ compose: Date.now() }`,
  Team → `TeamManagement` with `{ create: Date.now() }`, the rest push their screens on the current tab.
  - A new "create X" goes in that sheet, not into a header "+" or a screen-level floating button.
  - An in-screen "+" that adds to the list you're looking at (Teams, Tournaments) is fine.
- **Live first.** Any list of matches goes through `liveFirst()` (`src/utils/liveFirst.js`): live, then today's,
  then the rest in server order. Show the state with `StatusPill`.
- Secondary features (Marketplace, News, Ground Booking, Quiz, Video Analysis, Coaching, Umpires,
  Premium) are reached from the **Explore** sheet — the grid button in `AppHeader`, defined in
  `src/components/ExploreMenu.js` (`EXPLORE_SECTIONS`). A new screen that isn't a tab, a section or
  a pushed detail needs an entry there, or nothing can open it.
  Explore never repeats a Pavilion page: player search is Pavilion → Scout and grounds are Pavilion →
  Grounds (the old GroundBooking / FindPlayers screens are gone). Link to a Pavilion page with
  `navigate('Pavilion', { tab: 'Grounds' })` — the `tab` param picks the page.
- A horizontal chip/tab row that sits in a column next to a `flex:1` list needs
  `style={{ flexGrow: 0, flexShrink: 0 }}` — otherwise it stretches (empty list) or gets squeezed
  and clips its text.
- **Every cricket match has a ball type** — `leather`, `tennis` or `indoor`, lowercase — because My Stats splits a
  career by it. `POST /matches` normalises whatever it's sent and defaults cricket to leather
  (`backend/src/lib/ballType.js`). Tournaments keep their own spelling ("Leather"), so compare case-insensitively
  when matching a tournament by ball type.
- **Super Over innings are numbered from 101** (101/102 the first, 103/104 a second) — see
  `backend/src/lib/superOver.js`. Their runs decide the result and nothing else, so any new query
  that totals runs, wickets or balls for stats must filter them out with `REGULAR_INNINGS` /
  `REGULAR_OVER` / `REGULAR_BALL` (or `regularInnings()` on loaded rows). The result text names the
  winner first — "<Team> won the Super Over (scores level at N)" — so result parsers read it as a win.
- **The scoring screen is split.** `screens/ScoringScreen.js` owns all live-scoring state and handlers; its render
  lives in `screens/scoring/` (Scoreboard, ScoringBody, SetupScreen, RainSheet, and the sheets grouped by job:
  PlayerSheets, OverCompleteSheet, RunsSheets, WicketSheets, RunOutSheets, DroppedCatchSheets, MatchSheets; plus
  `styles.js` and `helpers.js`). Each piece destructures what it needs from the screen's `sc` object. A new value a
  piece reads goes into `sc` (declared before the first early return); a piece never holds scoring state itself.
- **Only the scoring screen turns landscape.** The app starts portrait (`AppDelegate.mm`, the Android manifest);
  `utils/useScoringOrientation.js` unlocks while Scoring is focused (rotate button, choice remembered) and locks
  portrait on blur. Landscape is two columns (`CreasePanel` left, `ScoringControls` right; insets from
  `landscapeStyles()` in `scoring/styles.js`). A sheet that can open on Scoring uses `components/SheetModal.js`, not
  `Modal`: iOS turns a portrait-only Modal's screen back upright. Notes in `docs/UI-UX-MODERNISATION-PLAN.md`.
- Rain: `Inning.oversLimit` (overs it was cut to), `Inning.rain.events` (stoppage log) and
  `Inning.revisedBy` ("D/L" computed, "DLS" typed in). The chase target is computed SERVER-side by
  `backend/src/lib/dlStandard.js` (D/L Standard Edition, G50 = 200) in `PATCH /matches/:id/innings/:id/revision`
  and `POST /innings`; par via `GET /matches/:id/dl-par`. Its tests reproduce ICC's worked examples — keep them passing.
- Shared links: `src/utils/shareLinks.js` (`matchLink(id)`, `tournamentLink(id)`) → public HTML pages
  `GET /m/:id`, `/t/:id` (`backend/src/routes/share.js`, rendered by `lib/sharePage.js`, always the
  production host). Their button opens `locallegends://match/<id>` / `tournament/<id>`, parsed by
  `parseDeepLink` and routed by `openFromLink` (same map as push taps, `utils/notificationRoute.js`).
  Anything user-typed in those pages goes through `esc()`.
- Payments: entry fees and ground bookings are the organiser's / owner's money, not ours. They go through
  **Razorpay Route** (`backend/src/lib/razorpay.js`, `routes/payments.js`). Each payee sets a UPI ID on
  `PayoutSetupScreen`, which creates a Razorpay linked account; we store its id and a masked label only.
  A payment is a Payment Link whose order carries the transfer to that account. The app opens it with
  `payThroughLink()` (`utils/payments.js`) and re-checks `GET /payments/:id` when the user comes back.
  `GET /payments/return` and the webhook (`POST /payments/razorpay/webhook`, needs
  `RAZORPAY_WEBHOOK_SECRET`) mark a payment paid; `settle()` makes that safe to happen more than once.
  Amounts are in paise and INR only. The payee's share is the amount less `RAZORPAY_FEE_PERCENT` (2.36)
  plus `PLATFORM_FEE_PERCENT` (0). Never put card or UPI handling in the app itself.
- A ground's owner is `groundOwnerId(g)` = `ownerId || submittedById` (`backend/src/lib/groundOwner.js`; nothing
  sets `ownerId` yet, a ground belongs to whoever listed it). Use it, or `ownedBy(uid)` in queries, rather than
  reading `ownerId` alone. The owner's screen is `OwnerBookingsScreen` (Explore → My grounds, or the ground's own
  page). It shows `GET /grounds/bookings/owner`, and Confirm / Decline call `POST /grounds/bookings/:id/status`.
  A booking paid online can't be declined; the refund has to go through Razorpay.
  The booker's side is `MyBookingsScreen` (Explore → My bookings, or the toast after booking). It shows `GET /grounds/bookings/mine`, has **Pay** for `pending_payment` bookings and
  Cancel (`POST /grounds/bookings/:id/cancel`, not allowed once paid online). Booking statuses: `requested`,
  `pending_payment`, `confirmed`, `declined`, `cancelled`.
- Live streams are bring-your-own. The scorer or creator sets `Match.streamUrl` (https only, cleaned by
  `lib/streamLinks.js`, set with `PATCH /matches/:id/stream`) from the scoring screen's *Live stream* sheet
  (`components/StreamSheet.js`). Spectators get WATCH on the Scorecard header and on the share page.
  `GET /overlay/:matchId` (`routes/overlay.js`) is a transparent score bar for OBS and other encoders to
  use as a browser source; it polls `/live-summary`, so it shows exactly what the app shows. It takes no
  token because it shows only public data. The fuller telecast design (pairing, the YouTube API) is still
  parked in `docs/LIVE-TELECAST.md`.
- Phone streaming: `GoLiveScreen` (Live stream sheet → "Go live from this phone") makes the phone the camera AND
  the encoder, landscape 1280×720, with the score bar burned in. Default is one tap through OUR video service,
  Cloudflare Stream (`backend/src/lib/cfStream.js`, `routes/liveStream.js`): `POST /matches/:id/live-stream` creates
  a Live Input and returns the ingest for the phone; `Match.streamUrl` becomes its HLS manifest, which the app plays
  in-app (`streamKind` 'local' → `components/LiveVideoModal.js`) and the share page opens in Cloudflare's player;
  `/end` logs `MatchStream.seconds` and disables the key; `GET` reports live / starting / replay. Free with limits:
  `STREAM_MAX_HOURS` (5), `STREAM_MONTHLY_LIMIT` (8 distinct matches per user per UTC month), replays kept
  `STREAM_REPLAY_DAYS` (30). Needs `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_TOKEN` (Stream: Edit) and
  `CLOUDFLARE_STREAM_CUSTOMER_CODE`; without them GO LIVE answers 503. The `MatchStream` table (migration
  `match_streams`) was applied to Neon on 2026-11-21. Streaming to the scorer's own YouTube /
  Facebook / custom RTMP (`utils/streamTargets.js`) is kept behind "Stream to your own channel instead". The bar is `components/ScoreBarOverlay.js` (fed by `/live-summary`),
  captured with view-shot and handed to the encoder (`native/LiveStreamer.js`). Native: iOS is a local pod,
  `ios/LocalPods/LiveStreamer` (HaishinKit 2.0.9 — the last CocoaPods release; Swift engine `LLStreamView` +
  ObjC glue, no xcodeproj edits); Android is `android/.../livestream/` (RootEncoder 2.5.2, built with Kotlin 2.0;
  newer ones need Kotlin 2.1+, which RN 0.88's Kotlin 2.2 now allows). The stream key is stored only on the phone (Keychain / EncryptedSharedPreferences), never sent to
  our API. Pods here are static frameworks: `USE_FRAMEWORKS=static pod install`. On the simulator a moving colour
  test pattern stands in for the camera so the whole pipeline (mixer → overlay → RTMP) runs. HaishinKit's CPU
  compositor needs overlay bitmaps at exactly the object's pixel size (`LLStreamView.fitted`) — a mismatch crashes.
- Clubs (`docs/CLUBS.md`): owner = `Club.createdById`, members in `ClubMember` (admin / member), teams via
  `Team.clubId`. Who may do what is `lib/clubAccess.js` alone; `GET /clubs/:id` hands it to the app as `viewer`.
  Screens: `Clubs` (Explore), `ClubDetail`, `ClubProfile` (create from the Create sheet's "Club", or edit).
- Displayed dates/times/numbers/prices go through `src/utils/format.js` (`fmtDate`, `fmtTime`,
  `fmtDateTime`, `fmtNumber`, `fmtPrice`, en-IN). A tournament's money (prize pool, entry fee)
  is in its own `registration.currency` — use `fmtMoney(n, currency)` / `CURRENCY_SIGN`, not `fmtPrice`. For a "today" date sent to the API use
  `localISODate()` — never `toISOString().split('T')[0]`, which is the UTC day (yesterday
  before 05:30 IST).
- Swipe-to-switch tabs/filters use `src/utils/useFilterSwipe.js` only. Wrap the switching
  content in a drag layer (`style={[{flex:1}, swipe.contentStyle]}` — keep `flex:1` when the
  inner view is flex) and key the inner view with `entering={swipe.entering}` (or
  `filterEntering(dir)`). Inside the Pavilion pager pass `enabled=false` — the pager owns the
  drag. Section overflow handlers expose `onOverflow.can = { back, fwd }`. Don't put RNGH
  gestures on large tap targets inside the pager (use `Pressable`) — they block its swipe.
- Status bars follow the theme: `barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'}`.
- Match the surrounding screen's style: heavy weights + letter-spacing. Archivo (the design's brand font) is
  bundled; Anton, the design's display face, is not.
- The app font is **Archivo** (Omnibus-Type, OFL 1.1), forced on every Text and TextInput by the react-native
  patch (`patches/react-native+0.88.0.patch`). `fontWeight` picks one of four faces: up to 500 → Regular,
  600 → SemiBold, 700 → Bold, 800+ → ExtraBold. Android maps weights in `res/font/archivo.xml` (registered in
  `MainApplication.kt`); iOS picks the face by PostScript name (`Archivo-Bold`) in the patch. Files live in
  `assets/fonts/` (with `Archivo-OFL.txt`) and Android `res/font/`. On iOS each needs BOTH a `UIAppFonts` entry
  and the file in the app target's Copy Bundle Resources (`project.pbxproj`), or iPhones silently draw the
  system font. Check: `ls <built>.app | grep Archivo`. Replaced Selawik on 27 Nov 2026.
- UI/UX modernisation is planned screen by screen in `docs/UI-UX-MODERNISATION-PLAN.md` (tokens and primitives
  first, then app-wide patterns, then screens in priority order). Measure with `cd frontend && npm run ux:audit`
  (`scripts/ux-audit.js`): font sizes, sub-11pt text, raw colours, spinners vs skeletons, empty states, keyboard
  gaps and accessibility labels, with the targets the plan sets.
- **Design system v2 — use it for new and touched UI.**
  - Tokens are in `src/theme/tokens.js`:
    - `type`: 12 roles, micro 11 through display 44, with `roleForSize(n)` to map an old size;
    - `space`: a 4pt grid, xxs 2 through 5xl 48;
    - `radius` and `concentric()`;
    - `touch`: a 44/48pt minimum and hitSlop 8;
    - `elevation(DS, level)`, which is theme-aware;
    - `motion`: springs and `pressScale`.
  - Primitives come from `src/components/ui` (`import { AppText, Button, IconButton, Card, ListRow, Avatar, Chip,
    StatusPill, Skeleton, SearchBar, TextField, Tabs, Sheet, Steps } from '../components/ui'`).
    - Text is `<AppText variant tone>`, not a raw `fontSize`.
    - Statuses go through `<StatusPill status>` (API strings map directly; `label` overrides the wording).
    - `IconButton` needs a `label`.
    - Quiet undo actions use `<Button variant="secondary" tone="danger">`.
  - Animations respect `useReducedMotion()` (`src/utils/`).
  - Every primitive is previewed in dark, light and sunlight in the dev-only **UI kit** (Explore → Developer →
    UI kit, `screens/UiKitScreen.js`). Check a primitive or token change there.
  - Before committing UI, run `npm run ui:guard`. It fails on new raw colours, raw `fontSize` or an unlabelled
    `IconButton` in added lines. For a deliberate exception, end the line with
    `// ui-guard: allow (<why>)`.
  - After changing a palette, run `npm run ui:contrast` (WCAG AA pairs per theme).
  - Exempt from the guard: the camera / Go Live UI, the burned-in score bar and the ball art.
- Mock data is intentional in design-derived screens — wire to `LegendsApi` /
  backend when implementing for real.
- This repo is **not under git**; back up before large refactors.
