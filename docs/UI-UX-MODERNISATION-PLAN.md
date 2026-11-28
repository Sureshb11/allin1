# Local Legends — modern UI/UX plan

Written 2026-11-23. A plan, not a changelog: nothing here is built yet.

## 1. What this is

The brief (18 Nov) asked for every screen, control and workflow to be audited and brought up to "a modern,
premium, professional enterprise-level standard" — fixing rather than reporting, and without breaking business
logic, adding duplicate features or redesigning for its own sake. This document turns that into a plan that walks
the whole app: where each screen stands today (measured, not guessed), what "modern" means for this app in 2026,
the shared foundations that make the work land consistently, and a screen-by-screen list in priority order.

**Scope:** 62 screens in `frontend/src/screens/`, 3 sport screens in `src/sports/rummy/screens/`, 63 shared
components, iOS and Android, in all three themes (`dark`, `light`, `sunlight` — `src/theme/ThemeContext.js`).

**Already done in earlier passes** (so this plan doesn't redo them): one safe-area `ScreenHeader` for pushed
screens, `EmptyState` / `LoadingState`, toasts instead of info pop-ups, iOS keyboard handling on most forms,
108 icon buttons labelled, pull-to-refresh on six lists, the unsaved-changes guard, the spectator LIVE tab and the
animated ball dock, and the phone streaming screens.

**How to measure progress:** `cd frontend && npm run ux:audit` (`scripts/ux-audit.js`) prints the numbers in
section 2 and a per-screen table. Re-run it at the end of every phase; the targets are in its output.

---

## 2. Where the app stands (measured 23 Nov 2026)

| Measure | Today | Target | Why it matters |
|---|---|---|---|
| Distinct font sizes (screens + components) | **39**, including half-sizes (7.5, 8.5 … 14.5) | ≤ 12 | No type scale. Hierarchy is set screen by screen, so nothing quite matches. |
| Text below 11pt in screens | **154** uses (worst: Scorecard 23, Scoring 15, SportScoring 15, TournamentDetail 14) | 0 | Unreadable outdoors and with older eyes, the exact conditions at a ground. |
| `Typography` / `Shadows` tokens used | **0 / 0** (they exist in `theme/index.js`) | every text / every raised surface | The scale is defined but never applied. |
| `Spacing` / `Radius` tokens used | **6 / 12** uses | the default | Raw values everywhere: padding 10 (289×), 14 (238×), 6, 3, 7, 9, 13; **39** different corner radii from 1 to 80. |
| Hard-coded colours in screens | **361** hex + 52 rgba | ≤ 20, each documented | Mostly white-on-accent and medal gold/silver/bronze (fine in every theme, but unnamed). The risk is the greys (`#666`, `#9ca3af`, `#d1d5db` in My Matches, `#DDD` in Grounds), which break `light` / `sunlight`. Colour tokens themselves are used well (4,189 `DS.*` references). |
| Spinners vs skeletons | **47** spinners; skeletons on 13 screens | lists and cards load as skeletons | A spinner hides layout; a skeleton shows the page is coming. |
| `EmptyState` | **30 / 65** screens | every list screen | |
| Pull-to-refresh | **26 / 65** screens | every list screen | |
| Form inputs the keyboard can cover, with no keyboard handling | **5** screens: ClubProfile, CreateProduct, EditPlayerProfile, RummyHome, RummyNewGame — plus TossLineup's player search, which sits mid-page | 0 | Search boxes pinned at the top of a list don't count. |
| Accessibility labels / tappable elements | **140 / 511** | every icon-only control labelled | Text buttons read their text; icon-only ones read nothing. |
| Text-scaling caps (`maxFontSizeMultiplier`) | **0** | on dense scoreboards and pads | With the phone's text size turned up, dense screens overflow. |
| Shared primitives | Two form kits (`components/create/`, `components/FormKit.js`), two press animations (`AnimatedPressable`, `PressableScale`), two skeletons (`Skeleton`, `Shimmer`), three avatars (`HexAvatar`, `PlayerAvatar`, `BatsmanAvatar`); **no** shared Button, Card, ListRow, Badge or Sheet | one of each | Polish applied to one copy never reaches the other. |
| Placeholder screens | **8** routes point at `PlaceholderScreen`; 2 are reachable (Quiz result, Badge leaderboard filter), 6 are never navigated to | 0 | The brief: no dead ends. |

**From the running app** (iPhone 17 Pro simulator, dark theme):

1. **Dock ball (not an app bug):** an empty gap where the centre ball should be turned out to be the dev setup. Debug
   builds load PNG assets from the Metro bundler, and with Metro stopped the ball image couldn't load. Release builds
   bundle images. The real finding: `ball_layer_green.png` and its ring are about 0.8 MB each for a 52pt button. Resize
   them to 3× display size (about 30 KB) in Phase 5.
2. **Three ways to create:** the header "+" (Home), the centre ball, and a floating "+" on the Cricket tab. The
   floating one also covers the date and venue of the LIVE match card under it.
3. **Matches list:** the LIVE match is sorted below three finished ones. Nothing in `MyMatchesScreen` puts live
   matches first. Cards are tall, about three per screen.
4. **Pavilion:** four stacked filter levels before any content: section pills → Players/Teams → Wins/Win %/Runs →
   Everywhere/Chennai. The podium uses pale pastel slabs that glare against the dark theme.
5. **You:** a second floating action bar sits just above the dock, and **Log out** is in it next to Share.
6. **Truncation:** names and venues cut mid-word ("Chennai Charg…", "QA test gro…").

---

## 3. What "modern" means for this app in 2026

Grounded in the platforms' own current guidance, not taste:

- **Floating, minimising bars.** iOS 26 puts the tab bar on a floating Liquid Glass surface over content and lets it
  minimise while scrolling. Toolbars get their colour from the content layer, with a scroll-edge effect separating
  them only when needed. The `GlassDock` already floats; it should minimise on scroll on every tab root
  (`AutoHideTabBar` exists) and headers should gain a scroll-edge blur. React Native 0.75 cannot draw Apple's
  actual glass material, so this uses `@react-native-community/blur` (already installed). Glass stays on bars and
  sheets, never on content.
- **Bolder hierarchy.** Material 3 Expressive (Android 16) moves to larger sizes, heavier weights and stronger
  hierarchy for headlines and key actions. That suits the Kinetic Athlete look: fewer sizes, bigger contrast between
  them.
- **Spring motion with a purpose.** Both platforms now use spring physics that respond to gestures. Standardise a
  small set of springs in Reanimated, and turn them off when the user has Reduce Motion on.
- **Content first.** At most two visible layers of navigation or filters above content, and one primary action per
  screen.
- **Accessible by default.** Touch targets at least 44pt (iOS) / 48dp (Android); text contrast 4.5:1 (3:1 for large
  text and for icons and borders); text that follows the phone's text size, capped only where a scoreboard would
  break.
- **Every theme, every screen.** Dark, light and sunlight are product features. A screen that only works in dark
  isn't finished.
- **Delight is for moments.** The wicket, six and milestone animations are the signature. Ordinary screens should be
  calm and fast, not animated everywhere.

---

## 4. Phase 0 — foundations (design system v2)

Everything else depends on this. All of it is additive: no screen changes behaviour.

| Deliverable | Detail |
|---|---|
| **Tokens** (`src/theme/tokens.js`) | **Type scale**, 11 roles: caption2 11 · caption 12 · footnote 13 · subhead 15 · body 17 · headline 17/700 · title3 20 · title2 24 · title1 28 · largeTitle 34 · display 44, each with weight, line height and letter spacing. Old values map to the nearest role (14.5→15, 9.5→11). **Spacing** on a 4pt grid: 2, 4, 8, 12, 16, 20, 24, 32, 40, 48. **Radius**: 4, 8, 12, 16, 20, 28, full. Inner radius = outer radius − padding, so nested corners stay concentric. **Elevation** 0–3 per theme. **Motion**: durations 120 / 200 / 320 ms and three springs (snappy, gentle, bouncy). **Hit slop** default 8. |
| **`AppText`** | `<AppText variant="title2" tone="muted">`. Replaces raw `fontSize` / `fontWeight`. Each variant carries `maxFontSizeMultiplier` (dense 1.2, body 1.6) and `fontVariant: ['tabular-nums']` for scores. |
| **Primitives** (`src/components/ui/`) | **Button** (primary / secondary / ghost / destructive; sizes; loading; haptic). **IconButton** (44pt minimum; `accessibilityLabel` required). **Card** (surface levels). **ListRow** (leading avatar or icon, title, subtitle, trailing value or chevron, swipe actions). **Chip / FilterChip**. **StatusPill** (LIVE · UPCOMING · FINAL · ABANDONED · REGISTERING). **Avatar** (team or player, logo or initials, merging the three). **Sheet** (one wrapper on `@gorhom/bottom-sheet`). **Tabs** (one implementation for section pills and underline tabs). **TextField** (merging the two form kits). **Skeleton** (merging `Shimmer`). **SearchBar**. |
| **Guard** | A check beside `npm run ux:audit` that fails when a changed screen adds a raw hex colour, raw `fontSize`, off-grid spacing or an unlabelled icon button. Documented exceptions: the camera screen and medal colours. |
| **Theme QA** | Every primitive previewed in dark, light and sunlight. A contrast script checks each text / surface pair against 4.5:1. |
| **Motion and haptics** | A `useMotion()` hook that returns no-op animations under Reduce Motion. One haptics map (`utils/haptics`): selection, success, warning, error. |

Rough size: about a week. Primitives come with before/after screenshots of one adopter each.

**Status, 23 Nov 2026 — Phase 0 done.** What shipped, and where it differs from the table above:
- `theme/tokens.js` has **12** type roles, not 11. Body is 16, not 17, because the app's Selawik runs large. A
  `callout` role (14) was added, since 14 is the app's most common size. The roles are micro 11 · caption 12 ·
  footnote 13 · callout 14 · subhead 15 · body 16 · headline 18 · title3 20 · title2 24 · title1 28 ·
  largeTitle 34 · display 44. `roleForSize(n)` maps an old size to its role.
- `elevation(DS, level)` is theme-aware: dark steps the surface up, light casts a shadow, sunlight draws a border.
- `useReducedMotion()` (`utils/`) takes the place of the `useMotion()` hook; each primitive reads it itself.
- The primitives are in `components/ui/`, imported as `import { AppText, Button, … } from '../components/ui'`.
  - Button has a `tone="danger"` option for quiet undo steps such as Cancel booking: secondary or ghost
    style with red text, rather than a solid red slab.
  - **Not done yet:** swipe actions on ListRow; folding the two older form kits into TextField. Both are left for
    the screens that need them.
- `components/Skeleton.js` and `Shimmer.js` were deleted. `ui/Skeleton` replaces them; ScorecardScreen now uses it.
- **Checks:**
  - `npm run ui:guard` covers new lines only.
  - `npm run ui:contrast` checks the WCAG pairs; all pass. Light mode's `textMuted` had to darken to `#676d74`
    to pass.
  - `ux:audit` now also counts AppText uses and the screens that use `components/ui`.
- **UI kit:** dev builds only. Open it from Explore → Developer → UI kit. It shows every primitive in all three
  themes.
- **First adopter:** My bookings (StatusPill, Button, AppText). Its status pill moved above the ground name: a long
  status such as "WAITING FOR GROUND" was cut off and crowded the name. No behaviour changed.

---

## 5. Phase 1 — app-wide patterns

| Pattern | Change |
|---|---|
| **One create action** | The centre of the dock is *the* create button on every tab: the ball for cricket, "+" for other sports. It opens a Create sheet (Match · Tournament · Team · Post). Remove the header "+" and the Cricket-tab floating "+". |
| **Navigation shell** | Dock minimises on scroll on every tab root. Header gets a scroll-edge blur and a large title that collapses to inline. |
| **Filters** | At most two visible layers. Everything else goes into a filter sheet (`StatsFilterSheet` is the model) with an active-count badge on the filter button. |
| **Live first** | Any list with matches pins LIVE (then today's) above the rest, using `StatusPill`. |
| **Lists** | `FlatList` for anything that can grow. Skeletons shaped like the real rows. Pull-to-refresh, pagination, and failed-load vs empty (the existing convention) on every list. |
| **Forms** | One `TextField`; keyboard handling on all 6 gaps; inline validation under the field; a sticky footer CTA; the unsaved-changes guard on every edit form. |
| **Feedback** | Toast plus a success haptic for completed actions. Native confirm dialogs only for destructive steps; undo where it's cheap. |
| **Text that fits** | No mid-word truncation of names: two lines, or the short codes already used in the streaming score bar ("QTXA"). |
| **Images** | Fixed aspect ratios, blurred placeholder while loading, no layout jump. |
| **Accessibility sweep** | Label the remaining icon-only controls. Check every touch target. Run the top 10 screens at the largest text size, and through VoiceOver / TalkBack, for reading order on the scoring screen. |


**Status, 23 Nov 2026 — Phase 1, slice 1: one create action (done).** You chose "the ball opens a Create sheet".
- The dock's centre button (the ball, or "+" in other sports) opens `components/CreateSheet.js`. Its first and
  biggest choice is **Start a match**. Then come **Schedule** (Start Match opens with "In 1 hr" picked),
  **Tournament**, **Team** (hidden for 1v1 sports) and **Post**.
- **Where each choice goes:**
  - Start, Schedule, Tournament and Team open on the tab you're on.
  - Post goes to the feed and opens its composer (`compose` param).
  - Team opens Teams with its create form up (`create` param).
- **Removed:** the feed header's "+" (AppHeader no longer has a compose button) and the legacy Home dashboard's
  floating "+".
- **Kept on purpose:** the in-screen "+" on Teams, Tournaments and Pavilion. Each adds to the list you're looking at.
- **Fixed in passing:** Start Match built its "In 1 hr / Today 6 PM" slots once at app load, so they went stale.
  They are now built each time the screen opens.
- **Next slices:** lists (skeletons, FlatList), filters, forms, feedback, text that fits, images, accessibility.

**Status, 24 Nov 2026 — Phase 1, slice 2: live first (done).**
- `utils/liveFirst.js` is the one match order. Live (and break) matches come first, then today's scheduled ones,
  soonest first. The rest keep the server's order: the sort is stable.
- **Used in:**
  - the feed's "From Your Circle" rail;
  - My Matches;
  - the Cricket tab's Matches list;
  - a team's Matches tab, where a tournament with a live game also moves to the top.
- **Match cards** (`MatchCard`, shared by My Matches and the Cricket tab) now use `StatusPill`. A completed match
  whose result says "abandoned" shows ABANDONED rather than FINAL.
- **Not changed:** tournament fixtures stay in round order, because the round is the point of that list.
- **Data note:** there are 8 matches still marked live from July–August. They were started and never finished,
  and they now sit at the top of "All". To clear them, finish or abandon them; there is no auto-close.

**Status, 24 Nov 2026 — Phase 1, slice 3: lists (first pass done).**
- `Skeleton.List` (`components/ui/Skeleton.js`) is the loading state for lists: rows, or `card` rows, shaped like the
  real ones, in place of a spinner.
- **Now on placeholders:** Notifications, Followers / Following, Find Players, Coaching, Umpires, News, Chats,
  Ground Booking, My bookings, the owner's bookings, Scorer board and Teams.
- **Failed loads no longer read as empty lists:**
  - Notifications said "You're all caught up!" while loading and after a failed load.
  - Followers spun for ever when its load failed.
  - Find Players, Coaching, Umpires, News, Teams and the posts list said "No … yet". Each now says "Couldn't
    load …" with Try again.
  - Find Players emptied its list when a pull-to-refresh failed; it now keeps what's on screen.
- **Teams:** the empty states use EmptyState. "No teams yet. Create one above" pointed at nothing; it is now
  "Create your side…" with a Create team button.
- **Audit:** spinners in screens 47 → 42; screens on `components/ui` 3 → 15.
- **Left for later passes:** pagination on the long lists (only Notifications pages today); pull-to-refresh on
  Tournament detail; turning the remaining `.map()` lists in ScrollViews into FlatLists (Team profile, Statistics,
  Looking for).

**Status, 24 Nov 2026 — Phase 1, slice 4: forms (first pass done).**
- `FormScreen` (`components/ui`): a scrolling form body that keeps the focused field above the keyboard and pins
  the main action to the bottom. The footer drops its home-indicator padding while the keyboard is up.
- **Keyboard gaps: 5 → 0.**
  - Club profile, Create product and Edit player profile use `FormScreen`.
  - The two rummy screens got keyboard avoidance. Rummy's START bar is no longer pinned under the keyboard.
- **Club profile moved to `TextField`.** "Club name is required" now shows under the field instead of in a toast.
  It loads with placeholders.
- **Create product:** the dock is hidden there, so it can't cover Post listing.
- **Unsaved input on sheets:** in Start Match and Create Tournament, a swipe down or a tap outside used to close the
  sheet and drop what you'd entered; only the X asked first. Now the swipe is off while there's input, and a tap
  outside asks the same question as the X.
- **Fixed in passing:** the font patch wrote into React Native's frozen style object. That crashed text fields
  whenever a form re-rendered with a field focused. It now writes into a copy.
- **Left for later passes:**
  - Android hardware Back on the two sheets still skips the question.
  - Folding the older form kits (`FormKit`, `components/create`) into `TextField`.
  - Inline errors on the remaining forms.

**Status, 24 Nov 2026 — Phase 1, slice 5: filters (done for the Pavilion).**
- `FilterSheet` + `FilterButton` (`components/ui`).
  - The button carries an active-count badge.
  - The sheet takes sections of chips, applies them live, and has "Show N …" and Reset.
- **Rankings** (Pavilion → Rankings) stacked four rows of controls: section pills, Players/Teams, the board chips
  (Runs / Wickets… or Wins / Win % / Runs) and the place chips (Everywhere / city / state).
  - The last two are now one Filters sheet, beside search.
  - "Ranked by … in …" under search says what's applied and opens the sheet.
  - Swiping across the list still steps the board, as before.
  - The chip row's own drag-scroll code went with it.
- **Checked against the rule:** My Stats, Scout, Grounds and the Cricket tab's Matches already had two rows.
- **Not yet checked:** Tournament detail. It's a signature screen, so it gets its own pass. `StatsFilterSheet`
  (Team stats, Team leaderboard) is a staged sheet with dropdown pages, kept for now. Moving it onto `FilterSheet`
  is a follow-up.

**Status, 24 Nov 2026 — Phase 1, slice 6: feedback (done).**
- Success toasts fire the system "success" haptic. They used a tap tick before.
- **Toasts can carry an action button** (`action: { label, onPress }`; the toast stays up 5s), and every toast is
  announced to screen readers.
- **Fixed in passing:** a tap action that raised a new toast (Undo, a notification's onPress) had that new toast
  wiped by the old one's fade-out.
- **Undo:** unsaving a post from the Saved list now offers Undo. It saves the post again and puts it back where it
  was.
- **Pop-ups that only announced something or reported an error became toasts:**
  - scoring: couldn't save, couldn't load the squad, no one to transfer to, transfer failed, scorer transferred,
    scoring handed over;
  - the innings break: couldn't resume the first innings;
  - the sport picker: "warming up";
  - other sports' scoring: "Match complete".
- **Kept as alerts:** every real choice (delete, cancel, decline, leave, transfer, end match, discard), and
  "Could not start the second innings", which stops the match.
- **UI kit → Feedback** previews success, error and undo toasts.
- **Next candidates for undo:** unfollow, dismissing a notification. Each needs a reverse call.

**Status, 24 Nov 2026 — Phase 1, slice 7: text that fits (first pass done).**
- `utils/names.js`: `fitTeamName`, `teamCode` (shared with the streaming score bar) and `shortPersonName`.
- **Two lines where the layout can grow:**
  - the Rankings podium ("Chennai Charg…" → "Chennai / Chargers");
  - the match summary's team names;
  - the career stat tiles ("BALLS FAC…" → "BALLS / FACED").
- **Short forms where it can't:** the scorecard's worm-chart legend, the partnership names ("R. Ashwin"), and
  Tournament detail's points table and knockout bracket.
- **Fixed in passing:** a podium column was only as wide as its name, so a name that wrapped shrank its bar. The
  columns are now fixed at 100 / 120 / 100.
- **Left:** about 150 single-line name labels in wide rows, where a cut is rare. They get checked screen by screen in
  Phase 2.

**Status, 24 Nov 2026 — Phase 1, slice 8: images (done for the photo surfaces).**
- `AppImage` (`components/ui`) plus `utils/imageRatio.js`.
  - The image's box is sized before the image loads, from a fixed ratio or a cached measured shape.
  - It shows a placeholder until the image loads, fades the image in, and shows an icon if it fails.
- **Feed photos:** they used to draw square and then resize as `Image.getSize` answered, so they jumped while
  scrolling. Now every photo is measured when the feed data arrives, and its shape is clamped between 4:5 and
  1.91:1. Wider images are now cropped slightly at the sides instead of showing as thin strips.
- **Marketplace thumbnails, product photos, ground cards and ground covers** use `AppImage`. They used to flash
  blank, and a broken link showed nothing.
- **Ball art:** only two of the eleven PNGs in `assets/ball/` are bundled. The ball draws at up to 260 pt, so the
  pixel size stays; they were compressed with pngquant 3.0.3 instead, with dimensions and alpha unchanged:
  - `ball_layer_green`: 824 KB → 228 KB, at quality 75–95;
  - `ring_layer_green`: 622 KB → 271 KB, at quality 85–98.
  Side-by-side crops of the seam, the soft edge and the glow showed no visible difference. The dock was checked in
  the simulator. To redo it: `pngquant --quality=75-95 --speed 1 --strip`.
- **Left:** avatars and logos. Small and already sized, they move to `Avatar` screen by screen.

**Status, 24 Nov 2026 — Phase 1, slice 9: accessibility (first pass done; Phase 1 complete).**
- **Icon-only buttons without a label: 8 → 0.** Fixed: post Like and comment Like (with their liked state), the
  ground favourite, the sport switcher, the Arena picker discs, image-picker tiles ("Add / Change / Remove logo"),
  and the squad search button.
- **Post media:** the post's double-tap area no longer swallows a poll. Polls are no longer one screen-reader item,
  so their answers can be reached.
- **Hit margins:** `hitSlop={8}` on 23 small icon buttons (back arrows, mute, camera flip, share, edit, save, …).
  The large ones were left alone so they don't steal taps from their neighbours.
- **`ui:guard`** now fails any new icon-only touchable without a label. **`ux:audit`** reports the count.
- **Largest text size** (iOS accessibility XXXL), checked on the feed, Explore and the UI kit:
  - The unread badge cut "51" to "5…", even at normal size. Badges now size to their digits and don't scale.
  - Explore tiles cut their titles and subtitles mid-word. Both now wrap to two lines, and titles are capped at
    1.1× so "Marketplace" stays one word.
- **Emoji show as "?" boxes in this iOS 26.3 simulator,** even with the font forced to Apple Color Emoji, so it
  isn't the app's font. The stored text is correct (U+1F642). It needs checking on a real phone.
- **Not done:** a VoiceOver / TalkBack pass on the scoring screen's reading order. It needs a person with the
  screen reader on.

## Phase 2 progress

**24 Nov 2026 — Cricket feed** (`components/FeedShared.js`, the feed for every match sport):
- **Already in place from Phase 1:** live matches lead the rail with a pulsing dot (liveFirst), photos hold their
  shape (AppImage), the action buttons are labelled, and double-tap shows the heart burst with a haptic.
- **The rail has three states:**
  - a placeholder card while loading. It used to say "No recent matches yet" during the load.
  - "Couldn't load matches" with Try again when the request fails.
  - an empty state with **Start a match** when there really are none.
- **The posts list has the same three states.** A failed load no longer reads as "No posts yet", and the empty
  state's **Share a moment** opens the composer.
- **Comments moved to the shared `Sheet`.** It's 60% of the screen, drags down to close, the input sits on the
  keyboard, and Post stays disabled until there's text. Close-then-reopen was checked. `ui/Sheet` gained one rule
  here: with fixed `snapPoints` its body fills the sheet, so a `Sheet.Scroll` with `flex: 1` takes the space
  between the title and the footer. Without that, the list collapsed.
- **Not changed:** the compose and post-menu modals. They're full forms and get their own pass.

**24 Nov 2026 — Start match** (`screens/StartMatchScreen.js`, the Create sheet's first choice):
- **A step strip, Create · Toss · Openers · Score** (`ui/Steps`, `MATCH_STEPS`), under the title for cricket. The
  toss and openers screens take the same strip next, so starting a match reads as one flow.
- **The team picker is the shared `Sheet`** (80%, drag to close), stacked on the Create sheet. It used to be a
  hand-built Modal with a spinner.
  - Loading shows placeholder rows.
  - A failed load says "Couldn't load teams" with Try again. It used to say "No teams yet".
  - Rows are `ListRow` with the team's crest (`Avatar`) and "No players yet" for an empty squad.
  - Search and the new-team name rise with the keyboard (`inputComponent={BottomSheetTextInput}`, new on
    `SearchBar` and `TextField`).
- **The form is on the design system.**
  - Format, ball and start time are `Chip`s. Venue and custom overs are `TextField`s.
  - Labels are 11pt (they were 9.5).
  - The picked teams use `Avatar`, with names on two lines.
  - The cards stop short of the VS badge and stay the same height.
  - The squad warning reads "Add players" and has a screen-reader label.
- **The pulse on empty team slots stops under Reduce Motion.** Custom overs accept digits only, three at most.
- **Fixed in passing:** a sheet opened from inside another sheet crashed ("No safe area value"), because sheets
  render outside the navigators' safe-area provider. `App.js` now has a `SafeAreaProvider` at the root.
- **Unchanged:** creating, scheduling, the squad round-trip, and the discard guard. Swipe-down is off while there's
  input, and the X asks "Discard this match?". These were checked in the simulator; Create itself wasn't tapped,
  so no match was made.
- **Still on the older create kit:** the drawer frame (`DrawerHeader`, `PrimaryButton`, `StickyFooter`). It's
  shared with Create Tournament, Ground and Post, so it moves for all four together.

**24 Nov 2026 — Toss & XI** (`screens/TossLineupScreen.js`, step 2 of starting a match):
- **The step strip** carries on from Start match, with Create ticked and Toss current.
- **The toss, bat/bowl and ball-intelligence answers are wide choice buttons.** Selected looks like a selected
  `Chip`. Long team names take two lines, and each button is a radio for VoiceOver.
- **Squad rows:**
  - Tick box, `Avatar`, the name on up to two lines, then shirt number and role.
  - C and WK are pills beside the row, not inside it. Nested in the row's touchable, they couldn't be reached
    with a screen reader.
  - Picked rows are tinted with an accent border.
- **The side's header** shows the team, "n/15 picked", and who's captain and keeper.
- **Search:** `SearchBar` now. Focusing it scrolls it to the top, so matches sit above the keyboard. The scroll
  view also adds the keyboard's height and dismisses it on drag.
- **Loading** shows placeholder rows, not a spinner. A failed load says "Couldn't load the squad" with Try again;
  it used to say "No players added yet". An empty squad offers **Add players**, which opens the team and reloads
  the list on the way back.
- **The sticky bar** shows both sides' counts (green once a side has players) beside **Confirm squads**. It was
  three initials and "+12" for whichever tab was open.
- **The bat flip** lands at once under Reduce Motion, and the result is announced. FLIP THE BAT is a `Button`.
- **Fixed sizes:** no text under 11pt (there were 10 uses) and no raw font sizes. The only hex colours left are
  the bat drawing's wood tones, which are art.
- **Unchanged:** the toss submit, the XI and captain/keeper rules, auto-picking the first 15, and the hand-off to
  scoring.
- **Checked in the simulator:** on a real upcoming match, without confirming, so nothing was saved.
- **Openers, step 3,** is inside Scoring. Its strip comes with the Scoring pass, after the file is split.

**24 Nov 2026 — Scoring, step 1: the split (no change in behaviour).** `screens/ScoringScreen.js` went from 4,540
lines to 2,214.
- **The screen still owns all the state and handlers.** What moved out is its render, into `screens/scoring/`:
  - `Scoreboard` and `ScoringBody` (the crease panel, extras row, runs grid, WICKET and More options);
  - `SetupScreen` (choosing the openers);
  - `RainSheet`;
  - the sheets, grouped by job: `PlayerSheets` (exit, new batter, bowler, add from squad), `OverCompleteSheet`,
    `RunsSheets`, `WicketSheets`, `RunOutSheets`, `DroppedCatchSheets` and `MatchSheets` (more options,
    settings, transfer, end reason, scores level);
  - `styles.js` (both stylesheets, unchanged) and `helpers.js` (the module constants).
- **How it was done:** each piece is the old JSX moved as it was. It reads the same values from one `sc` object,
  which the screen builds just before its first early return.
  - Babel's parser worked out what each block reads, so the object holds exactly those 203 names.
  - It also checked that no block calls a hook, reassigns a variable or reads a `let`.
  - The pieces sit in their original order, so modals stack the same way.
- **Checked in the simulator** on a labelled QA match (QA Test XI A v B), which was deleted afterwards:
  - the openers step and starting the innings;
  - a four, then caught (from the wicket type, to who took it, to the new batter);
  - More options, Other runs, Settings and Rain;
  - the exit sheet.
  - Everything saved and synced as before.
- **Next:** the polish the plan asks for, now that it can be done one piece at a time:
  - the Openers step strip in `SetupScreen`;
  - labels on icon controls;
  - an 11pt floor, and text-scaling caps on the pad;
  - multi-option alerts as sheets;
  - haptics per ball and on wickets.
  - Also seen on the way: the catch sheet's confirm button wraps its long label onto a second line.

**24 Nov 2026 — Scoring, step 2: the polish.**
- **The step strip reaches step 3.** Choosing the openers now shows Create ✓ · Toss ✓ · Openers, so the four steps
  of starting a match read as one flow. It's hidden for the second innings and Super Overs, which restart a match
  rather than open one.
- **An 11pt floor.** All 15 styles under 11pt now use the type scale's `micro`:
  - the LIVE tag, the sync pill, FREE HIT and the over labels;
  - DOT / SINGLE / DOUBLE and the other run labels;
  - the momentum and over-complete labels, the field and slot labels.
- **Text-scaling caps on the scoring surface** (`CAP` in `scoring/helpers.js`). The screen doesn't scroll and every
  pixel is a button, so:
  - the score and the run numbers stay fixed;
  - labels grow up to 1.1×;
  - the crease rows grow up to 1.15×;
  - the sheets aren't capped, because they scroll.
  - Nested text needs its own cap; without it, the wickets in "4/0" grew and were clipped at the largest size.
  - Checked at the largest Dynamic Type: the pad, crease panel and score hold their layout.
- **Haptics per ball:** an impact for runs, success for a four or six, a warning for a wicket. It used to be the
  same light tick for everything except a wicket.
- **The catch confirm button** now reads "Confirm wicket" with the scorecard line under it, centred. It used to be
  one long label that wrapped wherever it ran out of room.
- **Already in place:** every icon-only control has a label, from the accessibility pass. The three native alerts
  left are all committing choices (end on the D/L par, transfer the scorer, and the kept "Could not start the
  second innings"), so they stay alerts.
- **Checked on a QA match,** deleted afterwards: openers with the strip, a four, the largest text size, and caught
  to the new batter.
- **Seen on the way (Start match):** with the keyboard up, the first tap on Create only dismisses it. That's a
  follow-up for the create-kit drawer.

**24 Nov 2026 — Scorecard** (`screens/ScorecardScreen.js`, the spectator's match centre):
- **The score header collapses to a compact sticky bar.**
  - On LIVE, the big score card now scrolls with the page instead of sitting above it. As it leaves, the header
    crossfades from "Team v Team" to the scores on one line, e.g. "DVSX 203/5 (9.2) · ADC —", with the side not
    batting dimmed.
  - Every other tab shows that line from the start. The Scorecard, Squads and Overs tabs had no score on screen
    at all.
  - It runs on the native driver from the LIVE page's scroll. Moving the card rather than resizing it avoids the
    jitter of a block shrinking above a scroll view.
  - VoiceOver reads the header as one element with both scores.
- **An 11pt floor:** all 22 styles under 11pt, plus one inline size, use the type scale's `micro`.
  - That covers the dismissals ("c Anand b Bharani"), table headers, the LIVE and WATCH tags, squad roles and
    the C/VC badges, the summary award labels and the section labels.
  - The bowling table's "ECON" header no longer fit its 32pt column at 11pt, so it reads "Econ", like the LIVE
    tab's mini table, with no letter spacing.
- **Tabular figures** on the scores, table cells, win percentages and the live status line, so the columns line up.
- **Names never cut mid-word:** squad names take two lines ("Harikumar Balachandar" was "Harikumar Ba…").
- **A way back while loading:** the placeholder and "Scorecard not available" states now have a `ScreenHeader`.
  They had no back button.
- **Colours:** the white initials on team and award avatars use `DS.white`. The remaining hex values are the
  celebration overlay's art, the WhatsApp and Watch brand colours, and shadows.
- **Already in place:** every icon-only control has a label.
- **Not done yet:** the LIVE / REPLAY video as a card under the header. Today it's the WATCH pill in the header,
  which opens the player.
- **Checked in the simulator** on a live match (spectator view, read-only): LIVE scroll and the header crossfade,
  the Scorecard and Squads tabs.

**24 Nov 2026 — My Matches** (`screens/MyMatchesScreen.js`, and its `MatchCard`, shared with the Cricket tab's list):
- **A compact two-row card.**
  - It has a meta line (status pill, date, venue, format), then one row per side: crest (`Avatar`), name on up to
    two lines, and the score right-aligned in tabular figures with the overs beside it.
  - On a finished match, the winner is bold and the other side grey, with the result underneath.
  - About five fit on a screen. The old card was ~280pt (hexagons, scores stacked under the names, a breathing
    border), so three fitted.
- **Live now first.** On "All", live matches get their own "Live now · N" section, then "All matches". It replaces
  the black live ticker above the search, which used hard-coded greys and showed the same matches twice.
- **The floating "+" is gone.** The dock creates. An empty list offers **Start a match** instead.
- **Scorer actions** (Resume scoring / Transfer / Start match) are `Button`s beside the card's touchable, not inside
  it. Nested, they couldn't be reached with VoiceOver. The card reads as one sentence: both scores, status, date,
  venue, result.
- **The standard `ScreenHeader`** replaces the brand bar, which had a fixed 48pt top padding. Search is `SearchBar`,
  and loading uses `Skeleton.List` cards (`MatchSkeleton`).
- **Removed** ~250 lines of dead styles, the ticker, the pulse and the team-colour hex.
- **Checked in the simulator:** the live section, live cards with scorer actions, an upcoming card's Start match,
  and finished cards with the winner bold.
- **Not checked by eye:** the Cricket tab's own Matches list (`HomeScreen`) uses the same card.
- **Data note:** the 8 matches still marked live from July and August fill "Live now". They were started and
  never finished.

**24 Nov 2026 — Profile** (`screens/ProfileScreen.js`, the You tab):
- **The floating action bar is gone.** It sat above the dock and held Share, Edit, the sport switch, the theme toggle
  and Log out side by side.
- **Edit profile and Share** are two buttons under the follow counts, in the hero, where a profile keeps them. The
  plan said "the header", but the You tab's header is the app's own bar (Explore, chats, notifications), so they
  went just below it.
- **A Settings section** ends the page:
  - **Sport** opens the Arena picker;
  - **Appearance** is a Dark · Light · Sunlight segmented control. The old toggle only flipped dark and light, so
    sunlight couldn't be picked from here;
  - **Log out** is last, in red, with its confirmation kept.

  There is no separate Settings screen. Three rows didn't justify one.
- **Performance rows** (upload past stats with its review status, My stats & career, Saved posts) are one `Card` of
  `ListRow`s. A pending upload shows no chevron and does nothing on tap.
- **Primitives and tokens:**
  - team crests use `Avatar`, and team names wrap to two lines;
  - loading uses `Skeleton` shaped like the hero;
  - every font size is a type token;
  - the hex and rgba literals are tokens.
- **ux:audit** for the screen now shows 0 hex, 0 raw sizes and 0 under 11pt.
- **Checked in the simulator:** the hero with the new actions, Performance and Settings, scrolled to the end above
  the dock.
- **Not tapped:** the cover and avatar camera buttons, which write to the live account, and Log out.

**24 Nov 2026 — Edit profile** (`screens/EditPlayerProfileScreen.js`):
- **Already in place:** `FormScreen` (scrolls, keeps the field above the keyboard, pins Save) and the unsaved-changes
  guard.
- **Every input is a `TextField`:** label, accent border on focus, 48pt tall, read by screen readers. Email and phone
  have the right keyboard and autofill types.
- **Grouped:** About you · How you play · Where you play · Bio. Email and phone are full width: side by side, an
  email address didn't fit.
- **Errors go under the field.** A missing name or role shows under it, the form scrolls to it and a warning haptic
  plays; it used to be an "Almost there" toast. Every sport now needs a name, not just cricket.
- **A failed load can't wipe the profile.** The form used to open blank after a failed load, and Save then wrote
  blanks over the real profile. Now it shows a skeleton while loading, and "Couldn't load your profile" with Try
  again if the load fails.
- **Photo:** an `Avatar` with a labelled button ("Change profile photo") and a note that a new photo saves at once.
  City suggestions are `ListRow`s; other sports' roles are `Chip`s.
- **ux:audit:** 0 raw sizes (was 8), labels on all tappables.
- **Checked in the simulator:** opened with the real values, scrolled to the end, left without saving. Not checked:
  the keyboard (the simulator had the hardware keyboard on) and a real save.

**24 Nov 2026 — Rankings podium** (`screens/StatisticsScreen.js`):
- **Medal tokens, per theme.** `medalGold` / `medalSilver` / `medalBronze` (text, icons, borders) and `tintGold` /
  `tintSilver` / `tintBronze` (the wash behind them) are in all three palettes:
  - **dark:** bright medals on faint washes;
  - **light:** darkened until each holds text at AA on white;
  - **sunlight:** no washes, and silver is black.

  `npm run ui:contrast` checks each medal on a card. The lowest is light gold at 5.5:1.
- **The podium** was three pastel blocks (`#fef9c3`, `#f8fafc`, `#fff7ed`) with fixed dark text, glaring off the dark
  theme. Each step is now a medal-tinted wash outlined in its medal colour, and the place reads in the same colour.
  Initials avatars, the leader's pulse and glow, the double-tap star and the confetti all use the same tokens.
- **Each podium spot** is one button for screen readers ("First: name, value").
- **Podium type** is on type tokens.
- **Left alone:** shadows and the black "island" toast, which is black on purpose (4 `#000`). The rest of the
  screen's raw sizes (9) wait for the Leaderboard primitive shared with TeamStatLeaderboard.
- **Checked in the simulator** in dark mode. Light and sunlight are checked by the contrast script, not by eye.

**24 Nov 2026 — Tournament detail** (`screens/TournamentDetailScreen.js`):
- **Pull to refresh** on every tab, the bracket included. It re-reads the tournament, the table, the fixtures and
  your requests; the Stats tab reloads when you next open it. The screen used to load once, on open, and never again.
- **One sticky action, in words.** The floating "+" / person icon is now a bar under the tabs with one Button:
  - "Pay entry fee ₹N" when an approved entry still owes its fee;
  - else "Request to join";
  - else, for the organiser, "Add teams" (or "Add players").
- **A failed load isn't "not found".** Both states now keep the header, so there's a way back. A failed read offers
  Try again; a missing tournament says it may have been deleted.
- **Tabs read Overview · Points · Fixtures · Stats.** Their keys are unchanged, since routes and push taps pass
  `initialTab`. They're announced as tabs.
- **Type and colour:**
  - nothing under 11pt (was 14 uses), so the form letters in the table are readable now;
  - the table's figures are tabular;
  - trophy and medal icons use the medal tokens;
  - text over the cover uses `DS.white`;
  - the bracket's winning side uses the accent tint.
- **Left:**
  - **Collapsing banner header.** Each tab scrolls on its own, so it needs one shared scroll first.
  - **Sticky team column.** The points table fits a 375pt phone without sideways scrolling, so nothing scrolls
    under a sticky column.
  - **Remaining colours.** The orange and purple cap colours, a gradient on the cover and shadows (9 hex left).
- **Checked in the simulator:** a finished tournament (Overview, Points with form guides) and an ongoing one with a
  cover and logo, showing the organiser's "Add teams" bar (not tapped). The pull-to-refresh spinner wasn't caught
  on screen.

**24 Nov 2026 — Placeholders** (`PlaceholderScreen` and its eight routes):
- **Quiz result is a real screen** (`screens/QuizResultScreen.js`), built from what `POST /quizzes/submit` already
  returns:
  - correct answers out of the total, in a ring;
  - a line that fits the score;
  - rank today and points earned;
  - Share and Done.

  There's no streak: the API doesn't keep one. The quiz now `replace`s itself with the result, so Back doesn't reopen
  a scored quiz, and a failed submit says so instead of doing nothing.
- **The Badges "Filters" button is gone.** It opened a placeholder, and the badge leaderboard has nothing to filter by.
- **The six routes nothing opened are deleted:** MatchDetail, TeamDetail, HelpFAQs, ContactUs, ServicesProfile and
  VideoStreaming. So is `PlaceholderScreen.js` (a copy is in `backups/`).
- **The dock covered the quiz's Next / Submit.** Quiz and Quiz result are now in GlassDock's `FULLSCREEN` list.
- **Checked in the simulator:** the dock no longer covers Next. One quiz was submitted on the live account; its
  result row was deleted afterwards. I didn't see the result screen myself: by the time I looked, it had been
  dismissed.

**24 Nov 2026 — Verification code** (`components/OtpInput.js`, used by Login's code step and
`MobileVerificationScreen`):
- **Where the code is really typed:** Login's own inline step. `MobileVerificationScreen` is only reached from
  `SignUpScreen`, and nothing opens SignUp. Both now share one `OtpInput`.
- **`OtpInput`:**
  - one real input under four drawn boxes, so a tap anywhere focuses it and paste works;
  - autofill hints: iOS `oneTimeCode` (the code from Messages above the keyboard) and Android `sms-otp` (autofill);
  - the last digit verifies, with no extra tap;
  - a wrong code shakes the row (not under Reduce Motion), buzzes, clears the boxes and says "That code didn't
    match" under them. It used to be a toast saying "Invalid OTP".
- **Resend counts down:** 60 s after the first send, 120 s after a resend. Login's "Resend code" was tappable at once,
  as often as you liked.
- **The test-code chip stays.** The API still accepts 1234 for every number and sends no SMS
  (`backend/src/routes/auth.js`). The chip verifies straight away. It goes when a real SMS provider is wired.
- **Not done:** Android's SMS Retriever, which reads the code with no tap. It needs a native module and an SMS
  text carrying the app's hash, so it waits for the provider.
- **MobileVerificationScreen** is on tokens and primitives: 0 raw colours, sizes or spinners.
- **Checked:** a signed-out second simulator (iPhone 17e) reached the code step. It was then signed in by someone using
  the panel, which created a test account for +91 9000000001 in production; it still needs deleting. A wrong code
  wasn't tried on screen.

## Phase 3 progress (P2 screens)

**24 Nov 2026 — Notifications** (`screens/NotificationScreen.js`):
- **Grouped by day:** Today · Yesterday · This week · Earlier, newest first, as a SectionList.
- **Each row says when.** The screen showed `item.time`, which the API never sends, so no notification said when it
  arrived. It now shows `createdAt` through the new `fmtAgo()` in `utils/format.js` ("5m", "3h", "Yesterday",
  "Sat", "30 Aug"). `dayGroup()` sits beside it for the sections.
- **Compact rows:**
  - icon, title (2 lines), message (2 lines), time;
  - unread rows are bold, tinted, with a dot and the time in the accent;
  - a chevron only on rows that open something;
  - each row reads as one sentence to screen readers.

  The per-row "Mark as read" button and the 10pt uppercase type label are gone: opening a row reads it, and "Mark all
  read" stays in the header.
- **Fixes:**
  - "reminder" rows used `DS.warning`, which doesn't exist;
  - achievements use the gold medal token;
  - loading more shows skeleton rows instead of a spinner.
- **No swipe to clear.** The API has no delete route, so a swipe could only mark read, which a tap already does. It
  waits for `DELETE /notifications/:id`.
- **Duplicate "Match finished": fixed (backend not yet deployed).** `PUT /matches/:id` re-ran the whole completion
  block (result card, milestones, awards, tournament report, notifications) for every `status: 'completed'` it
  received, and the scoring screen could send two for one finish.
  - Now `claimCompletion()` (`backend/src/lib/matchCompletion.js`, 4 tests) claims the transition with one
    conditional update. Only the request that actually moves the match to completed runs that block, even if two
    race.
  - `ScoringScreen.endMatch` also runs once per match.
  - Matches finished before the deploy keep the duplicates they already sent.
- **Checked in the simulator:** your 51 unread, in This week and Earlier. No row was tapped.

**24 Nov 2026 — Chats and Chat** (`screens/ChatsScreen.js`, `screens/ChatScreen.js`):
- **Already in place:** previews, unread badges, a skeleton and a failed state on the list. In a thread: day
  separators, grouping by sender within 5 minutes, a real sending status (clock, tick, or failed with Retry), a jump
  to the latest with a count, and a composer that stays above the keyboard.
- **Chats list:**
  - the standard `ScreenHeader` with "N unread" replaces the bespoke bar;
  - times through the shared `fmtAgo()`;
  - rows on `AppText`, each one sentence to screen readers;
  - group heads announced as headers;
  - unread badges don't scale with text size;
  - 0 raw colours or sizes.
- **Chat:**
  - a light haptic on send, and a warning buzz if a message fails;
  - each bubble is one screen-reader element ("Karthick B, 6:40 pm: Hlo. Not sent");
  - poll options are radios or checkboxes with their checked state;
  - Retry, the jump button, mentions and the poll's backdrop have labels (11 of 13 touchables, was 5);
  - nothing under 11pt;
  - the poll overlay uses `DS.overlay`.
- **Not done:** swipe actions, read receipts and image messages. The chat API has no mute, archive, per-message read
  state or attachments.
- **Checked in the simulator:** the Chats list. No thread was opened, since opening one marks it read.

**24 Nov 2026 — Team profile** (`screens/TeamProfileScreen.js`):
- **The "8 spinners" weren't loading screens.** The screen already loads with a skeleton; the spinners were busy
  states inside buttons.
  - Follow / Request to join, both modals' Cancel / Save / Add, Add (a found player) and Add photo are now `Button`s
    with their own loading state.
  - Four remain, inside small icon buttons: the logo camera, Message, Add by name and Search.
- **Members:** `Avatar` (photo or initials) replaces a hard-coded green circle. Each row reads as one sentence:
  name, number, captain / vice-captain, owner / admin, role. The pencil says "Manage <name>".
- **Labels:** cover and logo (the logo is only a control for an admin), tabs announced as tabs with counts, role chips
  as radios, gallery photos as "Photo 2 of 9". The gallery delete button said "Close"; it now says "Remove photo".
  17 of 25 touchables labelled (was 12 of 33).
- **Tokens:**
  - icons over the cover use `DS.white`, and its buttons `DS.overlay`;
  - 0 hex (was 10);
  - nothing under 11pt (was 7).

  The photo viewer stays a fixed dark overlay on purpose.
- **Kept:** the parallax cover header and the member-row layout. `ListRow` has no slot for the jersey number and
  C / VC / Owner badges.
- **Checked in the simulator:** Matches and Squad on D-Vigo-S XI, as its admin. Nothing was edited, and the camera
  buttons weren't tapped.

**24 Nov 2026 — Tournaments list** (`screens/TournamentsScreen.js`, the Cricket tab → Tournaments):
- **The banner badge is a `StatusPill`** on a surface backing, so it reads over any photo. It was a white pill with
  black text in every theme.
  - Labels: OPEN · FULL · ONGOING · COMPLETED.
  - **UPCOMING** for a tournament that hasn't started but isn't taking entries. Cards used to say OPEN above a footer
    reading "Registration closed".
- **Taps open at once.** The card played a 0.4 s bounce and only then navigated. It now squeezes while it opens and
  reads as one sentence: name, state, date, place, teams.
- **Dates go through `fmtDate`** ("5 Sep 2026"); `startDate` was printed raw.
- **Primitives and tokens:**
  - `SearchBar` (its placeholder was `DS.faint`, nearly invisible);
  - Bracket / Standings / Join / Host a tournament as `Button`s, in sentence case;
  - loading as `Skeleton.List`;
  - the "+" is labelled "Create tournament";
  - Ongoing and Full use `DS.warn`, and fallback banners `DS.limeDark`, instead of a 9-colour palette;
  - no raw font sizes (was 10) and nothing under 11pt. The 3 hex left are shadows.
- **Filters follow the badge** (`listKey()`): All · Open · Upcoming · Ongoing · Completed.
  - Open now means taking entries right now.
  - The new Upcoming chip holds not-started tournaments that are full, closed or invite-only, so they don't vanish
    from every chip except All.
  - On the live data "Open 9" became Open 1 · Upcoming 8.
- **Checked in the simulator:** the list, including two cards now reading UPCOMING. Also, by the way, the Cricket
  tab's Matches list on the shared `MatchCard` (the My Matches follow-up), which renders correctly.

**24 Nov 2026 — Teams** (`screens/TeamManagementScreen.js`, the Cricket tab → Teams):
- **The role tag tells the truth.** Every card under My Teams said CAPTAIN, hard-coded on that tab. It now shows
  OWNER, CAPTAIN or VICE-CAPTAIN from the team's owner and your own player row, and nothing for an ordinary member.
- **Crests use the team's logo** through `Avatar`; they were always initials.
- **Squad / Stats / Follow are `Button`s**, in sentence case. Follow carries its selected state.
- **Each card reads as one sentence:** name, members, your role, record. The tilt-on-press is off under Reduce
  Motion. The tabs are announced as tabs.
- **Facepile:**
  - one initial in a 30pt hex (two letters at the 11pt floor spilled out of a 28pt hex);
  - faces overlap by 4pt, so C / VC / WK tags no longer cover each other;
  - the badges don't scale with text size.
- **Tokens:**
  - losses bar in `DS.danger`;
  - the two unused colour palettes removed;
  - the search placeholder in `DS.textMuted` (was `DS.faint`, nearly invisible);
  - nothing under 11pt;
  - 1 hex left (a shadow).
- **Data note:** every card shows 0 W · 0 L · 0 D, including teams with finished matches. The local
  `GET /teams/categorized` sends a computed `record`, so the deployed API most likely predates it. Check after the
  next deploy.
- **Checked in the simulator:** My Teams (OWNER tags, the D-Vigo-S logo, the facepile tags) and Followed.

**24 Nov 2026 — Grounds** (`screens/GroundsScreen.js`, Pavilion → Grounds):
- **The map can be opened.** It was fully built (clusters, price pins, long-press to add a ground), but nothing set
  `viewState` to `'map'`. A List · Map segmented control now sits under the filters.
  - iOS only for now: Apple Maps needs no key.
  - Android has no `com.google.android.geo.API_KEY` in its manifest and would show a blank map. Add the key, then flip
    `MAP_AVAILABLE`.
- **The header is measured**, not a fixed 110pt, so the first card clears the new control.
- **No invented prices.** A ground with no price showed "₹250 / 👤" in the list and "₹500" on its map pin. Now the list
  shows a price only when the owner set one ("/ person"), and the pin shows the sport's icon instead.
- **Cards read as one sentence:** name, area, sport, verified, bookable, price, rating.
- **Tokens:**
  - photo overlays use `DS.overlay` and `DS.white`;
  - map pins are on the theme (were fixed white with black text);
  - the admin banner uses `DS.warn`;
  - card and map text is on type tokens;
  - nothing under 11pt (was 4);
  - hex 16 → 3 (shadows).
- **Not done:**
  - The bottom-sheet-over-map pattern.
  - The labels on the admin review and add-ground forms (5 of 21 touchables labelled).
  - An empty band above "Your location", which was there before this change.
- **Checked in the simulator:** List (no grounds near Chennai Airport yet, so the empty state shows) and Map.
- **The map froze the app** the first time it was opened. `useSupercluster` stored the clusters in state and refreshed
  them from an effect keyed on `bounds` and `options`, an array and an object the map builds fresh on every render. So
  every render set state again ("Maximum update depth exceeded"), and taps stopped landing. It now computes clusters
  by value. Re-checked: with the map open there are no loop errors, and List / Map switch both ways.

**24 Nov 2026 — Scout** (`screens/LookingForScreen.js`, Pavilion → Scout):
- **Already in place:** a skeleton on first load, named type chips, one action per row (Connect / Sent / Mark filled),
  and buttons with their own text.
- **No spinners:** loading more shows skeleton rows, and a filter change shows placeholder rows like the first load,
  instead of a centred spinner.
- **Screen readers:**
  - each listing is one element ("Looking for an Umpire · Club level · T20. Suresh Balakrishnan · Porur. 4mo ago
    · T20");
  - type chips are tabs with their selected state;
  - the floating "+" is labelled "Post a listing" (was "Add").
- **Tokens:** nothing under 11pt (was 3), and the confirmation island's text uses `DS.white`.
- **Checked in the simulator:** the All list with your own listings (Mark filled) and others' (Sent). Nothing was
  tapped.

**24 Nov 2026 — Find players** (`screens/FindPlayersScreen.js`, now Explore → Community → Find players):
- **It could not be opened.** It was registered, and nothing navigated to it. It now has an Explore tile, as the project
  rule asks for any screen that isn't a tab, a section or a pushed detail.
- **The role filter works:**
  - The chips came from Scout's list ("Wicket-keeper"), while rows are bucketed as "Wicketkeeper", so that chip
    never matched anyone. The chips now use the same role names as the rows.
  - Any cricket player with an unknown or default role was filed as a Batter. They now have no role and no chip.
- **No fake verification.** A green tick was awarded for playing 120+ matches, which verifies nothing; it's gone.
- **Rows:**
  - `Avatar` with the player's photo, which was never shown;
  - team · city without a "—" for a missing city;
  - "12 matches", not "12 mts";
  - names on 2 lines;
  - each row one sentence to screen readers.
- **Primitives and tokens:** `SearchBar`, `Chip`, `Button` (the no-sport state, whose text read `DS.text`, a token that
  doesn't exist), one neutral role chip instead of per-role pastels. 0 hex (was 11), 0 raw sizes (was 9).
- **Checked in the simulator:** opened from Explore; 307 cricketers, role chips, and no role on a player without one.

**24 Nov 2026 — Ground detail** (`screens/GroundDetailScreen.js`):
- **No invented venue rules.** A ground without a description was given three made-up rules ("No outside food
  allowed", and so on). The section now appears only when the owner wrote something, titled "About this ground".
- **Price is per hour.** The detail page always said "/ hr", and the form stores `pricePerHour`. The Grounds list now
  says "/ hr" as well; the earlier "/ person" there came from the old 👤.
- **Not found has a way back:** the back button plus an `EmptyState` with "Go back". It was a bare line of text.
- **Buttons:** Bookings / Book now / Call ground / Submit review / Request booking are `Button`s with loading states,
  which removes both spinners.
- **Screen readers:**
  - the review stars were each labelled "Favourite"; they're now radios ("4 stars") with their checked state;
  - date and time-slot pickers are radios;
  - Call names the ground.
- **Tokens:** stars use the gold medal token; photo controls use `DS.white` / `DS.overlay`; the weather icon uses theme
  colours. 0 hex (was 13), and nothing under 11pt.
- **Not checked in the simulator:** there are no grounds in the database to open, and I didn't create one in
  production to test with.

**25 Nov 2026 — Login** (`screens/LoginScreen.js`; the code step was done with OTP entry):
- **Why Send OTP is grey:** it stays disabled until all ten digits are in, and nothing said so. A live hint under the
  field now counts down ("5 more digits"). The validation toasts behind it could never fire, because the buttons are
  disabled until the input is valid.
- **Screen readers and autofill:**
  - the country picker reads "Country code India +91. Change";
  - countries in the sheet are radios with their checked state;
  - the phone field is labelled, with `telephoneNumber` / `tel` autofill;
  - the name field is labelled, with `name` autofill;
  - its clear button said "Close" and now says "Clear name".

  All 6 touchables are labelled (was 2).
- **Tokens:** the 12 "hex colours" were dead fallbacks (`DS.blueSoft || '#3b82f6'`), since the tokens always exist;
  they're gone. Every font size is on type tokens. The phone and name inputs are 18pt, because 20pt clipped the
  placeholder on a small phone.
- **Kept:** the signature hero, the blue accent and the gradient button.
- **Checked in the simulator:** a signed-out iPhone 17e with five digits typed. Nothing was sent.

**25 Nov 2026 — Player profile** (`screens/PlayerProfileScreen.js`):
- **The hero clears the status bar by the measured inset**, not a fixed 52pt.
- **Names wrap to two lines.** "Suryakumar Yadav" beside the Follow button was cut to one line.
- **Primitives:**
  - `Avatar` for the photo or initials;
  - Follow is a `Button` (secondary, or primary when following) with its selected state;
  - the non-cricket "Analysis not available" block is a compact `EmptyState` that says what's true: shot analysis is
    cricket-only.
- **Screen readers:** the rank pill reads "Number 4 in runs", and the name is a header.
- **Tokens:** nothing under 11pt (the rank pill's label was 8.5pt), and 0 raw sizes (was 10).
- **Not done:** the shared `ProfileHero` with the You tab that the plan suggests. The two heroes do different jobs (a
  full cover photo for yourself, a compact row with a rank for others).
- **Checked in the simulator:** opened from Find players. The loading skeleton, then the career board, a two-line
  name, and Follow (not tapped).

**25 Nov 2026 — Team stat leaderboard** (`screens/TeamStatLeaderboardScreen.js`, a board opened from a team's or
tournament's Leaderboard tab):
- **The ranked column was invisible on dark.** The value each row is ranked by ("HS", "Runs", …) and the loading
  spinner used `DS.primary`, which no palette defines (only the scoring screens' own tokens have it). It fell back
  to black text. It's now `DS.lime`.
- **Medals from the theme:** the podium and the top-three badges use `medalGold` / `medalSilver` / `medalBronze`,
  the same as Rankings, with numbers in `DS.bg` on them. It was a fixed palette with near-black text.
- **States:**
  - loading is `Skeleton.List` rows, not a centred spinner;
  - empty is an `EmptyState`, and when filters are on it offers "Clear filters".
- **Screen readers:**
  - each table row is one sentence ("4. Suresh Bala, M 11, Runs 284, SR 202.9, HS 67");
  - each podium spot reads "First: Mani BP, 102";
  - the filter chips say what they're set to;
  - Filters announces how many are applied.
- **Tokens:** 0 hex (was 10), 0 raw sizes (was 11), the overlay is `DS.overlay`, and initials use `DS.white` on
  `DS.limeDark`.
- **Not done:** the shared Leaderboard primitive with Rankings that the plan suggests.
- **Checked in the simulator:** D-Vigo-S XI → Leaderboard → Highest Scores, with the podium, the table and a visible
  HS column.

**25 Nov 2026 — Player setup** (`screens/PlayerSetupScreen.js`, the new player's Role · Game · Style steps):
- **"Skip" fits.** The theme toggle floated over the top bar, so Skip was squeezed into 40pt and wrapped to "Ski / p".
  Skip and the toggle now share the row.
- **No remote background image.** The background was a photo from a third-party "aida-public" URL, downloaded on the
  first screen a new user sees and shown at 30% opacity. It's gone, and the ambient tint stays.
- **The shared `Steps` strip** (Role · Game · Style) replaces the hand-made dots and the "STEP 2 OF 3" caption. It
  reads "Step 2 of 3, Game".
- **Primitives:** Continue / Save & continue is a `Button` (loading, disabled), and the profile check is a
  `LoadingState`, not a bare spinner.
- **Screen readers:**
  - role cards are checkboxes (you can pick more than one);
  - batting styles and bowling options are radios;
  - the bowling picker says what's set;
  - Player / Spectator read their description.
- **Tokens:** 0 hex (was 5, all `DS.onLime || '#fff'` fallbacks and an rgba backdrop), and 0 raw sizes (was 10).
- **Not checked in the simulator:** the screen appears only for a brand-new account, and I didn't create one in
  production to see it.

**25 Nov 2026 — Match setup** (`screens/MatchSetupScreen.js`, toss and squads for every sport except cricket):
- **A failed load isn't an empty team.** Failed roster requests read "No players in this team yet", and Start then
  refused for want of a squad. It's now `cloud-off` with Try again.
- **An empty team offers "Add players"**, which opens its Squad tab.
- **Start match:**
  - it's a `Button`, disabled until the toss and the choice are in;
  - a line above it says which is missing (instead of a toast after the tap);
  - the footer clears the home indicator by the measured inset (was a fixed 28pt).
- **Loading** is skeleton rows (it's a list), under the header with its way back.
- **Screen readers:** toss winner and choice are radios, team tabs are tabs ("Mumbai Mavericks, 11 of 18 picked"),
  and player rows are checkboxes. Team and player names wrap to two lines.
- **Tokens:** 0 hex (`DS.onLime || '#fff'` fallbacks), 0 raw sizes. The subtitle names the two teams.
- **Not checked in the simulator:** it opens only after creating a match in another sport, which would write to
  production.

**25 Nov 2026 — Sport scoring** (`screens/SportScoringScreen.js`, the pad for every sport except cricket):
- **Haptics per event,** as on the cricket pad. Wickets, cards and fouls buzz a warning; goals and boundaries buzz a
  success; everything else taps lightly. Undo ticks. A failed save buzzes a warning and toasts the server's reason.
- **Nothing under 11pt** (was 15 places, some at 8pt). The pad's digits and captions are capped at 1.15×, so they stay
  inside their buttons at the largest Dynamic Type.
- **The timeline's team label is `teamCode()`** ("CC"), not `slice(0, 5)` ("Chenn").
- **Screen readers:**
  - pad buttons read "4, boundary";
  - extras and Undo are labelled;
  - player chips are radios;
  - action buttons name the team ("Goal for Mumbai Mavericks");
  - period chips are tabs.

  8 of 12 touchables labelled (was 3).
- **Tokens:** every text size but the 30–42pt pad digits is on type tokens.
- **Kept:** the scoring tokens (`theme/scoringTokens.js`, which has its own `primary`) and the layout. End match keeps
  its confirmation, since it's a committing step.
- **Not checked in the simulator:** using it means scoring a live match in another sport.

**25 Nov 2026 — Innings break** (`components/InningsBreakScreen.js`, between the innings of a cricket match):
- **The primary action says what it starts:** "Start 2nd innings", or "Start the chase" for a Super Over. It was
  "Continue scoring". It and "Hand over" are `Button`s.
- **The hand-over picker** loads with skeleton rows (it was a spinner). Candidates use `Avatar`, read "Hand scoring
  to <name>, <team>", and names wrap to two lines. Cancel is a `Button`.
- **Screen readers:** "Ended by mistake? Resume…" announces when it's busy, and the D/L revise row has a hint.
- **Tokens:** every size is on type tokens, nothing under 11pt (was 4 places), and the score stays at display size.
- **Not checked in the simulator:** it appears only between the innings of a live match.

**25 Nov 2026 — Create tournament** (`screens/TournamentScreen.js`, Create → Tournament):
- **Already in place:** five steps plus a review step that is the preview (the plan's "review before publishing"),
  drafts, and an unsaved-changes guard.
- **The three native alerts stay.** Each is a real choice: continue a draft or start fresh, discard edits, or leave
  without publishing.
- **Screen readers:**
  - category cards are radios with their checked state;
  - progress steps read "Step 2 of 5, Format, done", and only completed steps act as buttons;
  - each review block's Edit names its section;
  - the category error is announced.
- **Tokens:** the category error was `#ff4444` and is now `DS.dangerTxt`. Every size is on type tokens, and nothing is
  under 11pt (the step labels were 9.5pt and still fit at 11pt).
- **Checked in the simulator:** opened from Create, step 1 with the progress row, then closed with nothing entered.

**25 Nov 2026 — Ground booking** (`screens/GroundBookingScreen.js`, Explore → Ground Booking):
- **Bug: you could only ever book today.** The date was fixed to today's ISO date. A strip of seven day chips
  (Today, Tomorrow, then weekday + date) now picks the day; slots, the header subtitle and the confirmation all follow
  it.
- **Price wording:** "per session" was wrong, since the price is per hour. It now reads "per hour", matching Grounds.
- **A failed load is not an empty list:** `cloud-off-outline` + Try again. The empty copy is now "No grounds open for
  booking yet", which is true when no owner has turned booking on.
- **The confirmation alert stays.** Booking commits to a slot and may lead to a payment.
- **Screen readers:** each slot reads "Book 18:00 at <ground>".
- **Tokens:** the availability pill uses `DS.tintDanger` / `DS.tintAccentStrong`, and every size is on type tokens.
- **Checked in the simulator:** the empty state and the day strip; picking Fri 27 changes the subtitle to that day.
  There are no grounds in the database, so slots weren't seen.

**25 Nov 2026 — My bookings and Bookings received** (`screens/MyBookingsScreen.js`, `screens/OwnerBookingsScreen.js`):
- **Owner side brought up to My bookings:**
  - its hand-made pills (one a raw `#F59E0B` amber) are now `StatusPill`s, with the same kinds as My bookings and the
    owner's own wording;
  - the pill sits above the slot, as on My bookings, instead of beside it, where long labels wrapped and squeezed the
    slot;
  - Call / Decline / Confirm are `Button`s with loading states. Decline and Confirm name the booker and the slot for
    screen readers ("Confirm Ravi, 6pm, Fri 27 Nov").
  - Every size and gap is on tokens.
- **Both screens:**
  - the filter is `Tabs variant="segmented"`;
  - money goes through `fmtPrice`, so a paid ₹99.50 no longer rounds to ₹100;
  - a failed load says "Check your connection and try again", not the server's raw "Not Found";
  - Pay names the ground for screen readers.
- **The Cancel and Decline alerts stay:** both are destructive and the other person is told.
- **Checked in the simulator:** My bookings opens on the failed-load state. The live API answers 404 for
  `/grounds/bookings/mine` and `/owner` even signed out, so those routes aren't deployed yet. Rows weren't seen.

**25 Nov 2026 — Create a listing** (`screens/CreateProductScreen.js`, Marketplace → Sell):
- **Errors go under the field.** They were toasts, one at a time, that disappeared while you scrolled to find the
  field. Now all three show at once, with the warning haptic, and typing clears that field's error.
- **Post waits for an upload.** You could post while a photo was still uploading, and the listing went out without
  it. Post now reads "Uploading photo…" and is disabled until the upload finishes.
- **"Venue" is now "Location".** The field had a search key and said "Search for a venue…", but it is free text and
  nothing ever searched. Its helper says what it's for ("Where a buyer can collect it").
- **Primitives:**
  - the fields are `TextField`s, with required marks and length limits of 80 / 1000;
  - the categories are `Chip`s;
  - photos are `AppImage`s, with "Photos · 2 of 5" above them.
- **Screen readers:** Add photo is labelled and reports busy; each remove button reads "Remove photo 2" (it said
  "Close").
- **Cleanup:** removed about 60 lines of dead header styles and a garbled import block, and replaced the raw `#fff`.
- **Checked in the simulator:** Marketplace → Sell. Tapping Post with every field empty shows the three errors under
  their fields, nothing is sent, and backing out leaves without a prompt.

**25 Nov 2026 — Sport picker** (`screens/SportPickerScreen.js`):
- **The honeycomb stays as it is.** On top of it:
- **List mode, for screen readers and Reduce Motion.**
  - The same 19 sports as a plain list: icon, name, tag or "Warming up", and a radio for the selection.
  - It opens in the list when VoiceOver/TalkBack (new `utils/useScreenReader.js`) or Reduce Motion is on. A
    top-bar button switches both ways, for anyone.
  - Picking from the list moves the hidden honeycomb too, so switching back shows that sport in the centre, and
    PLAY, the colour and the tag follow it.
- **Reduce Motion respected in the honeycomb as well:** no ripple-in, glow breathing, START pulse, focus ring pulse
  or idle animation. Everything just appears.
- **The focus tick works on iOS:** it used `Vibration` on Android only, and now uses `haptic.tick()`.
- **Bug: no way back.** Opened from Profile → Sport, the only exit was choosing a sport, because the edge swipe pans
  the honeycomb. A labelled back arrow now shows whenever there's a screen to return to. After sign-in there's none,
  and no arrow.
- **Screen readers:**
  - START reads "Play Football", or "Kho-Kho is almost match-ready" with a hint;
  - the title reads "Choose your arena" as a header.
- **Checked in the simulator:** You → Sport opens the honeycomb with the new buttons. List mode works, and picking
  Football re-themes the screen and centres it back in the honeycomb. Back returns to Profile with Sport still
  Cricket. Nothing was saved, because a sport is saved only by PLAY.
- **Not checked:** the automatic list with VoiceOver or Reduce Motion actually turned on.

**25 Nov 2026 — My stats** (`screens/MyPerformanceScreen.js`, Pavilion → My Stats; standalone from MyCricket and
Video Analysis):
- **A failed load is not "No stats yet".** It now shows `cloud-off-outline` with Try again, and stats already on
  screen stay when a pull-to-refresh fails.
- **Standalone header:** the hand-drawn hero is now `<ScreenHeader title="My Performance" />`, above the scroll, so
  the back arrow no longer scrolls away.
- **Loading:** the skeleton is built from the shared `Skeleton` (it had its own shimmer) and keeps the same
  career-line-then-table shape.
- **Empty:** `EmptyState` with "Start a match". It said "Score a live match" with a cricket icon on every sport.
- **Cleanup:** removed a `careerStatus` state that nothing ever set, two unused imports and the raw-size styles.
- **Checked in the simulator:** Pavilion → My Stats shows the career board and the share button as before.
- **Not checked:** the standalone route, and the failed-load state.

**25 Nov 2026 — Go Live setup** (`screens/GoLiveScreen.js`, Scoring → Live stream → Go live from this phone):
- **The camera UI stays dark in every theme, as planned.** It sits on a live picture, where a light sheet would
  glare. Its colours are now one named `CAM` set instead of about 30 scattered hex values. Every font size is on
  type tokens, and the corners are on radius tokens.
- **GO LIVE says why it's disabled.** It used to just grey out. Now a line above it reads "Allow the camera and
  microphone first." or "Paste your YouTube stream key to go live.", and the same text is its screen-reader hint.
- **Screen readers:**
  - the platform chips are radios ("Stream to YouTube");
  - each field is labelled (server URL, "YouTube stream key", watch link), and so is the remember-key switch;
  - section labels are headers;
  - "Open settings" is a button.
  - The "← Use Local Legends streaming" link read the arrow aloud. The arrow is now an icon.
- **The no-encoder fallback** follows the theme, and no longer pads the safe area twice (`ScreenHeader` already
  does).
- **Haptics:** a tick on picking a platform, impact on GO LIVE.
- **Not checked in the simulator:** this needs a live match you're scoring, and we don't create production matches
  just to view a screen. Rotating the controls with the phone held sideways is still to do.

**25 Nov 2026 — Cricket tab** (`screens/HomeScreen.js`, the `Home` route; see decision 2):
- **718 lines down to 316, and every one that went was never rendered:**
  - a match "hub" and a `LiveMatchCard`, with their roughly 90 styles;
  - a share helper;
  - a "Guest Scorer" modal with a hard-coded fake QR code (nothing ever opened it);
  - a menu table, a status helper, a search `query` that nothing ever set, and a chase-line calculation the card
    never displays.
- **Two wasted requests on every focus:** it fetched the whole players list and `getMe`, then never read either.
  Each visit now makes one request, for the matches.
- **A filter with no matches is not "No matches yet".** With matches loaded but none upcoming, it now says "No
  upcoming matches" with Show all. The true empty state is `EmptyState` with "Start a match".
- **Screen readers:**
  - the section pills and the filter chips are tabs with selected states;
  - the active filter reads its count ("upcoming, 10").
- **Motion:** the section slide is skipped under Reduce Motion, and a tick plays on each section or filter change.
- **Shared controls** (`theme/controls.js`): the filter count, the segment count and the card label were 10–10.5pt.
  All three are now 11pt.
- **Checked in the simulator:** the Cricket tab shows Matches with ALL 37 and live matches first. UPCOMING
  filters to 10, with its count. TEAMS swaps in the Teams section.
---

## Phase 3 progress (P3 screens)

**25 Nov 2026 — Badges** (`screens/BadgeDetailScreen.js`, `routes/badges.js`, `LegendsApi.getUserBadges`):
- **Bug: every user "had" every badge.**
  - "My badges" called `GET /badges`, which returns all 8 seeded badges, so each showed a tick and "Earned:
    undefined";
  - "Available" showed the same 8 with a "0/100" progress bar computed from nothing;
  - the leaderboard route returned bare `{ userId, _count }`, so every name read "undefined".
  - In the database, 0 badges have been awarded.
- **Backend:**
  - new `GET /badges/mine` (signed in): the user's earned badges with `earnedAt`;
  - `GET /badges/leaderboard` now returns name, avatar, badge count and points.
  - `npm test` is 123/123.
  - **Needs a deploy:** until then, My badges shows the failed state on production, which is honest.
- **App:**
  - Promise.all instead of three requests in a row, `Skeleton.List` while loading, and a failed state per tab
    (rows on screen stay when a refresh fails);
  - segmented `Tabs`, `AppText`, medal tokens on the top 3, `Avatar` rows and `fmtDate`;
  - no invented progress;
  - an empty My badges points to Available.
- **Not checked in the simulator:** the only way in is an "achievement" notification, and nothing in the backend
  awards badges yet, so none exists.
- **Open question:** either build the awarding (First Century, Hat-trick Hero and the rest from match events), or
  leave badges unreachable until it exists.

**25 Nov 2026 — Saved posts / a player's posts** (`screens/PostsListScreen.js`, Profile → Saved posts):
- **Already in place:** the shared `PostCard`, a failed state, `FeedSkeleton` while loading, and Undo on unsave.
- **Failures were silent:**
  - a failed like or save did nothing on screen, and now shows a toast;
  - a failed comment threw an unhandled rejection and the comment just vanished. It's now caught and toasted.
- **Undo stays up 5s**, the app's time for an Undo. It was 2.6s.
- **Empty state:** the hand-built card is now `EmptyState`. The saved list offers "Go to the feed", which opens the
  Home tab rather than stacking a second feed on Profile.
- **Cleanup:** removed the dead header styles and unused imports. Spacing is on tokens, and the separator is at
  module scope.
- **Checked in the simulator:** Profile → Saved posts shows the one saved post under "Saved posts · Cricket". The
  bookmark wasn't tapped, because that would unsave a real post.

**25 Nov 2026 — Scorer board** (`screens/ScorerBoardScreen.js`, Explore → Scorer board):
- **Screen readers:** each row is one element: "Rank 2, name. 12 matches scored, 1,480 balls. Fielders named 80%,
  shots mapped not used." It read as six loose fragments. Rows with no player profile aren't announced as buttons.
- **Top 3** get the medal tokens, as on the other leaderboards. Avatars are `Avatar` (it used a hand-made initials
  hex), and names wrap to two lines.
- **Failed state** reads "Check your connection and try again", not the raw server error.
- **Type and tokens:** all text is `AppText`. The "SCORED" label was 10pt and is now micro (11pt). Spacing and
  corners are on tokens, and the skeleton is card-shaped with an avatar.
- **Checked in the simulator:** Explore → Scorer board shows the failed state with Try again. The live API answers
  404 for `/scorers/leaderboard` even signed out, so the route (commit 5e46ad7) isn't deployed yet. Rows weren't
  seen.

**25 Nov 2026 — News** (`screens/NewsFeedScreen.js`, Explore → News):
- **Bug: no story could be read.** The body was fetched and never shown, and nothing was tappable. Cards showed a
  snippet that always ended in "…", even when the text was shorter.
  - Tapping a card now opens the full story in place, and tapping again closes it.
  - The animation is skipped under Reduce Motion, and the chevron shows open or closed.
  - Screen readers hear the state ("expanded") and a hint.
  - "…" appears only when the summary really is cut.
- **Sport-aware:** the title said "Cricket News" on every sport. It now reads "Football news" and so on, and so
  does the empty copy.
- **Primitives and tokens:**
  - the category pills used raw hex (`#c4b5fd`, `#7dd3fc`) at 10pt with dark text on bright fills. They are now
    one tinted pill at micro size;
  - the 9pt author initial is now `Avatar`;
  - times use `fmtAgo`, and reading time counts words properly.
- **No hero image:** stories have no image field, so the plan's "fixed image ratio" doesn't apply yet.
- **Checked in the simulator:** Explore → News shows "Cricket news · 8 stories". Tapping the first story opens its
  full text, with the chevron flipped.

**25 Nov 2026 — Coaching and Umpires** (`screens/CoachingScreen.js`, `screens/UmpireScreen.js`, Explore):
- **Bug: every umpire level filter was empty.** Levels are stored lowercase (`local`, `district`, `state`) and the
  server matches exactly, but the app sent `District`. Registering also saved `Club`, a second spelling. The app now
  sends and saves lowercase, with capitalised labels.
- **Missing filters:** "Local" umpires and "All-round" coaches exist in the data, but had no chip, so they could
  only be found under All.
- **Bug: Register as an umpire never checked its result.**
  - A failure closed the sheet as if it had worked, and an empty name did nothing.
  - Now a missing name shows an error under the field, a failure shows a toast and keeps the form, and success
    says "You're listed".
- **Coach cards:**
  - one touchable per card, labelled with the whole row. A Book button was nested inside a card that did the same
    thing.
  - The booking date error goes under the field.
  - Prices use `fmtPrice`.
- **Umpire cards:**
  - a contact that's a phone number can be tapped to call;
  - availability is a `StatusPill`, and the level is one tinted pill. The raw `#e8b4f8` and the per-level colour
    fills are gone.
- **Primitives:**
  - `Chip` filters, `Avatar`, `AppText`, `TextField`, `Button` with loading, and `IconButton` close;
  - empty states per filter, with Show all or Register.
  - No raw colours, sizes or spinners remain in either file.
- **Checked in the simulator:**
  - Coaching lists coaches, opens the booking sheet, and Request with no date shows the error under the field.
    Nothing was sent.
  - Umpires: District now returns its 2 umpires. Before, it returned none.
- **Not checked:** the register submit, because it would create a real listing.

**25 Nov 2026 — Premium** (`screens/PremiumScreen.js`, Explore → Premium):
- **It promised things the app doesn't do:**
  - "24/7 premium customer support";
  - "Unlimited Storage";
  - "AI-powered video analysis";
  - "Advanced Analytics … tactical reports";
  - "booking discounts" on premium grounds.
- **Now it says what's true:** "Everything is free. There's no paid plan."
  - Six features that really exist, each a `ListRow` that opens it: scoring, career stats and rankings,
    tournaments, ground booking, and find players. Live streaming is listed without a link, because it starts from
    a match you're scoring.
  - The streaming row shows the real limits: 8 matches a month, 5 hours each.
  - "Not built yet: Video analysis".
- **Tokens:** the raw `#ffd700` and `#ef4444` and the green wash are gone; the crown uses `medalGold` on `tintGold`.
  130 lines are down to 83.
- **Checked in the simulator:** Explore → Premium shows the honest list, and the Tournaments row opens Tournaments.

**25 Nov 2026 — Get paid** (`screens/PayoutSetupScreen.js`, Explore → Get paid):
- **Already in place:**
  - the Razorpay trust notes (we never hold the money, the split, and settlement timing);
  - a masked UPI label (`ab••••@okhdfcbank`);
  - a success toast.
- **Off the old kit:**
  - FormKit `Field` / `SectionCard` / `GradientButton` are now `TextField`, `Card` and `Button`;
  - fields carry autofill hints (name, phone, email);
  - validation errors play the warning haptic.
- **"Keep ab••••@okhdfcbank" is a real button.** It was bare `Text` with `onPress`: no role, and a tap target one
  line tall. "Change UPI ID" is a secondary `Button`.
- **Failed load** reads "Check your connection and try again", not the raw server error.
- **Tokens:** all text is `AppText`, and spacing and corners are on tokens.
- **Checked in the simulator:** Explore → Get paid shows the failed state. The live API answers 404 for
  `/payments/payout-account` even signed out, so payments aren't deployed yet. The form wasn't seen.

**25 Nov 2026 — Ball Lab** (`screens/BallLabScreen.js`, dev-only):
- **Kept as it is, on purpose.** It's the workbench for the ball art, which CLAUDE.md exempts from the guard. Its
  "hard-coded colours" are the three real palettes it previews the ball against, so tokenising them would defeat
  the point. The plan's "Tokens" item is closed as not applicable.
- **Registered in dev builds only** (`{__DEV__ && …}`, like UiKit). The long-press that opens it was already
  dev-gated, but the route shipped in release.
- **The "☀ Sunlight" chip drew "?"** because the bundled font has no sun glyph. It now reads "Sunlight".
- **Checked in the simulator:** long-pressing the logo opens Ball Lab in the dev build. Both the dev and release
  bundles build.

**25 Nov 2026 — Followers and following** (`screens/FollowListScreen.js`, Profile / Player / Team → counts):
- **Bug: "Follows you" named the wrong person.** `followsBack` means the row and the *subject of the list* follow
  each other, so on anyone else's list "Follows you" was false. It now reads "Mutual", which is true in both tabs
  and on every list. It was also 9.5pt, and is now micro (11pt).
- **The Follow button is reachable.** It sat inside the row's touchable, which a screen reader treats as one
  element. The row and the button are now siblings.
  - The button is a `Button` (primary "Follow" / secondary "Following") with a loading state.
  - Screen readers hear "Follow Sandeep Kumar" or "Following …, double tap to unfollow".
- **Primitives:**
  - the segment is `Tabs variant="segmented"` with the count in the label;
  - the hand-made initials avatar is now `Avatar`, rounded for teams;
  - all text is `AppText`, with spacing on tokens;
  - removed about 30 lines of dead header and empty-state styles.
- **Checked in the simulator:** Profile → "5 Following" shows players and teams, each with the right avatar shape.
  Followers shows one follower with Follow beside the row. Follow wasn't tapped.

**25 Nov 2026 — Edit team, and a dead end on Team profile** (`screens/EditTeamProfileScreen.js`,
`screens/TeamProfileScreen.js`, `utils/keyboard.js`):
- **Edit team was already on the form kit** it shares with Create Team: sections, labelled fields, an unsaved-changes
  guard, Save in the header, and a failed state.
  - Fixed: a validation failure showed a toast on top of the errors under the fields. It now plays the warning
    haptic and focuses the first field with an error, which may be scrolled out of view among eleven fields.
  - `useFocusOrder` gained `getFieldProps.focus(key)` for this. The change is additive.
- **Bug found on the way in: Team profile was a dead end.** Any failed load showed a bare "Team not found." with no
  header and no back button (the screen hides the stack header and draws its back arrow over the cover), and no
  Try again. The only way out was an edge swipe.
  - It now has the standard `ScreenHeader`, "This team doesn't exist" only when the server says not found, and
    otherwise "Couldn't load this team" with Try again.
- **Live data:** Profile → My team (D-Vigo-S XI) fails on production every time. The same database reads succeed
  with the local code, so the deployed API is behind; one more reason for the pending deploy.
- **Checked in the simulator:** the failed state with back and Try again.
- **Not checked:** Edit team itself. It opens from the team page, which doesn't load on production right now.

**25 Nov 2026 — My Cricket removed; My Sports** (`screens/MySportsScreen.js`):
- **My Cricket was unreachable, so it's deleted.** The route was registered, but nothing navigated to it. Its tiles
  (Matches, Performance, Rankings, Teams, Tournaments, Scout, Coaching) live on the Cricket tab, the Pavilion and
  Explore. The file, its import and its route are gone, the same as PlaceholderScreen earlier. The plan's "one set
  of stat cards shared with My Stats" is moot.
- **My Sports:**
  - a failed load read "No sports yet". It's now `cloud-off-outline` with Try again, and rows already on screen
    stay;
  - a `Skeleton.List` replaces the spinner;
  - the empty state's "Pick a sport from the Arena" now has a "Choose a sport" button;
  - "Switch sport in Profile" went to Profile to find its Sport row. "Add or switch sport" now opens the picker
    directly;
  - its own 19-entry sport table is gone, replaced by `sportMeta()` and `SportIcon` from the registry;
  - roles go through `roleLabel` ("Batter", not the raw value);
  - the ACTIVE badge was 10pt and is now micro (11pt);
  - each card reads "Football, Batter, active sport" with a switch hint;
  - all text is `AppText`, with tokens.
  - The switch confirmation stays, because the whole app reloads.
- **Not checked in the simulator:** My Sports opens only from Scout or Find players when your profile lacks a
  sport, and this account has one.

**25 Nov 2026 — Club profile: skipped (decision).** Clubs are half-built.
- The backend has a `Club` model and full routes (list, get, create, update).
- The app has only `ClubProfileScreen`, a create/edit form, and nothing navigates to it. There's no club list or
  club page.
- The form is already on `FormScreen` and `TextField`, so the plan's "no keyboard handling, 2 spinners" is out of
  date.
- The user chose to leave it as is for now. The options were to remove the screen, or to finish clubs as a feature
  of its own (a list, a page and an Explore entry).

**25 Nov 2026 — Marketplace** (`screens/MarketPlaceScreen.js`, Explore → Marketplace):
- **States:** it showed "No products yet" while loading and when the load failed. Now a skeleton shows while
  loading, a failed load gets `cloud-off-outline` with Try again, an empty filter says "Nothing matches" with
  Clear filters, and a truly empty market says "Nothing for sale yet" with "Sell something".
- **Contact is reachable.** It was nested inside the card's touchable. The card and the Contact `Button` are now
  siblings. Screen readers hear "title, ₹price, location, sold by …", and Contact names the seller and the item.
- **Cards:**
  - photos at a fixed 4:3 ratio, as the plan asked, so the grid doesn't jump;
  - `Avatar` for the seller;
  - the description is gone from the card (it's on the detail page), so the price stands out;
  - text was 8–10pt in places and is now 11pt at the smallest.
- **Primitives:** `SearchBar` replaces the hand-made search, whose clear button was labelled "Close". The filters
  are `Chip`s, all text is `AppText`, and spacing is on tokens.
- **Checked in the simulator:** Explore → Marketplace shows the search, the chips, and "Nothing for sale yet" with
  "Sell something".
- **Not seen:** the grid itself, because there are no products in the database.

**25 Nov 2026 — Listing detail** (`screens/ProductDetailScreen.js`, route `MarketPlacePostDetail`):
- **Already in place:** the photo carousel with dots, the sticky Share / Contact seller footer, and separate "Listing
  not found" vs failed-load states. This is the plan's carousel and sticky contact.
- **Bug: the dock covered Contact seller.** The route wasn't in GlassDock's `FULLSCREEN` list, so the floating dock
  sat over the pinned footer. It's added.
- **The footer clears the home indicator by the real safe-area inset.** It was a fixed 30pt.
- **Primitives:**
  - Contact is a `Button` (with loading) that names the seller and the item;
  - Share is a labelled `IconButton`;
  - all text is `AppText`, with the title as a header;
  - the dots sit on a scrim and announce "Photo 2 of 3";
  - spacing and corners are on tokens.
- **Not checked in the simulator:** there are no listings to open.

**25 Nov 2026 — Match insights removed** (`screens/MatchInsightsScreen.js`):
- **It had already been retired, but the code stayed.** TeamProfile's match rows were its only route in, and an
  earlier change pointed them at Scorecard, like every other match tap ("retiring it here", in TeamProfile's
  comment). The screen and its route stayed registered with nothing able to open them.
- **Deleted:** the file, its import and its route, as with My Cricket and PlaceholderScreen.
- **Kept:** `LegendsApi.getMatchInsights` and the backend's `/matches/:id/insights`, which are harmless if Scorecard
  ever wants them.
- **The plan's "charts on the token palette" is moot.** Both the dev and release bundles build.

**25 Nov 2026 — Match stats** (`screens/MatchStatsScreen.js`, every sport except cricket):
- **States:**
  - a failed load was a bare "Couldn't load match stats." with no retry. It's now `EmptyState` with Try again;
  - a failed live poll keeps the score already on screen;
  - loading is `LoadingState`;
  - a match with nothing recorded says "No stats yet", and for a scheduled match "They appear here once the match
    starts". It used to be a scoreboard over empty space.
- **Scoreboard:**
  - a `StatusPill` shows live, final or scheduled (nothing said which before);
  - the team badges were the name's first two letters and are now `Avatar` from `teamCode`;
  - team names wrap to two lines instead of shrinking on one;
  - the card reads as one element: "Chennai 2, Mumbai 1, live".
- **Screen readers:** each stat row reads as one element ("Corners, Chennai 3, Mumbai 5"), as does each player row.
  Section titles are headers.
- **Type:** all text is `AppText` (the 12.5pt and 13.5pt sizes are gone), with spacing on tokens.
- **Not checked in the simulator:** it opens only for non-cricket matches, and reaching one means switching the
  account's active sport, which writes to the profile.

**25 Nov 2026 — Past-stats flow** (`HistoricalStats{Question,Source,Upload,Success}Screen.js`, new
`screens/historicalStats/StepLayout.js` + `Choice.js`):
- **One layout, as planned.** The four screens each drew their own top bar, 32pt title and footer. Now they share
  `StepLayout`:
  - the standard `ScreenHeader` with back and an optional Skip;
  - a `Steps` strip (Source · Upload · Done; Question is the yes/no before it);
  - a title and subtitle, a scrolling body, and a footer pinned above the home indicator.
  - The choice rows are one `Choice` component.
  - The four screens went from 571 lines to 379, plus the shared parts.
- **Bugs:**
  - Source's "Enter Manually" had a chevron, as if available, and opened a native `alert()` saying "coming soon",
    as did "Connect Platform". Both are now dimmed "Later" rows that do nothing, and the copy no longer names other
    companies' apps.
  - Source's Skip went back, which in onboarding landed on the question you'd just answered. In onboarding it now
    finishes the flow; from Profile it goes back.
  - Question said "cricket stats" whatever the sport. It uses the sport's name.
  - Success's Continue reset to MainApp without the sport, so the app fell back to its default. The sport is
    passed through now.
  - Icons were white on lime, which is low contrast. They're `onLime` now.
- **Upload:**
  - the confirmation is a real checkbox (role and checked state);
  - each remove button reads "Remove screenshot 2" (it said "Close");
  - the ball type uses segmented `Tabs`;
  - Submit is a `Button` that says why it's disabled ("Add at least one screenshot." or "Tick the confirmation
    above").
  - "Submit Proof" / "Uploading proof to Admin…" now read "Submit for review" / "Uploading…".
- **Success:** under Reduce Motion the tick is simply there, and the timer is cleaned up on unmount. The copy says
  where to watch the review (Profile).
- **Not checked in the simulator:** the flow appears during onboarding, or on Profile only until past stats are
  approved, and this account's are approved.

**25 Nov 2026 — Splash, and the native launch screens** (`components/SplashScreen.js`,
`ios/allin1/LaunchScreen.storyboard`, Android `styles.xml` + `colors.xml`):
- **Bug: the first thing every iOS user saw was React Native's default launch screen.** It was white, with "allin1"
  (the old project name) and "Powered by React Native", then a jump to the dark app. It's now the dark theme's
  background (`#0f131f`, the colour the JS splash opens on) with nothing on it, so launch → splash → app reads as
  one dark sequence.
- **Android had the same flash.** `AppTheme` had no `windowBackground`, so the system's white or black showed
  before JavaScript drew. It's set to the same dark colour (`@color/launch_background`).
- **The JS splash already meets the plan:** it shows only while App reads the saved session and sport on a cold
  start, a warm start never remounts it, and nothing pads it out. So "cap it, skip on warm start" is true by
  construction. On top of that:
  - Reduce Motion now gets a plain fade, with no spring, pulsing ring or drifting background;
  - the pulse and drift loops are stopped on unmount (they ran on);
  - the theme toggle is gone (the splash ends before you could reach it; Appearance lives in Profile);
  - screen readers hear "Local Legends, loading".
- **iOS build fixed and the launch screen verified (same day).** Current Xcode accepts deployment targets from
  iOS 15.0 only, and the build stopped before compiling:
  - the app target in `allin1.xcodeproj` was still 13.4 and is now 15.1, matching the Podfile's
    `platform :ios, '15.1'`;
  - the Pods kept their podspecs' own minimums (13.4, 12.0, down to 9.0). The Podfile's `post_install` now raises
    any pod below 15.1 to 15.1.
  - `USE_FRAMEWORKS=static pod install` was re-run (CocoaPods 1.15.2, from `~/.gem/ruby/2.6.0/bin`). `Podfile.lock`
    changed only its checksum.
  - A clean Debug build succeeds in about 7½ minutes with 0 errors; the warnings are third-party deprecations.
  - On the simulator, a cold start shows the dark launch screen, with no "allin1" and no "Powered by React
    Native", then the app, still signed in.
- **Android's launch window was not rebuilt here.** The theme change is a one-line XML edit and passes `xmllint`.

**25 Nov 2026 — Rummy** (`sports/rummy/screens/Rummy{Home,NewGame,Game}Screen.js`):
- **The plan's "no keyboard handling" was out of date.** Home and New game already use `KeyboardAvoidingView` with
  interactive dismiss, and the game's player header was already pinned outside the scroll view.
- **Bug: the score grid was misaligned.** Every round row starts with a 40pt round-number column, and the player
  header row had no cell over it, so each player's scores sat under the wrong part of the header. The header now
  has an "RD" cell of the same width, and the columns line up.
- **Bug: tapping a player chip on Home deleted them at once,** with no label and no way back. It's labelled "Remove
  …", and a 5s Undo re-adds them.
- **Bug: Add Player in a game was iOS-only** (`Alert.prompt`). On Android it said to use New Game, which can't add
  to a game in progress. It's now a small sheet with a `TextField` on both platforms, and a failure is toasted.
- **"WINS 🏆" drew "?"** because the bundled font has no trophy glyph. It's a trophy icon now.
- **States:**
  - a failed game load spun forever with no header. It now has `ScreenHeader` and Try again;
  - Home's games list gets a skeleton and a failed state (it showed "No games yet").
- **Screen readers:**
  - each player column, round row and game card reads as one sentence;
  - the W/OD/MD/F buttons read "Asha: Open drop, 25", and each score field is named;
  - New game's options and player chips are checkboxes with checked states;
  - the number fields are labelled.
- **Layout and tokens:**
  - Home's fixed 44pt top padding is now the safe-area inset;
  - the footers clear the home indicator by the real inset (they were a fixed 28);
  - the 9.5pt and 10pt labels are 11pt, and raw rgba colours are now `overlay`, `tintDanger` and `tintAccent`;
  - Start game, Enter score and Save round are `Button`s.
- **Not checked in the simulator:** Rummy opens only after choosing it in the Arena picker, which saves it as the
  account's primary sport on production.
---

**25 Nov 2026 — Scorecard** (`screens/ScorecardScreen.js`, signature screen, so its hero and celebrations stay):
- **Bug: a failed load was a dead end.** It said "Scorecard not available" with no retry, whether the match was gone
  or the network blinked. Now:
  - "This match doesn't exist" only when the server says not found;
  - otherwise "Couldn't load the scorecard" with Try again;
  - a failed live poll keeps the card on screen.
- **Summary tab:**
  - "Awards not available" also covered a failed request. It's now "Couldn't load the awards" with Try again,
    versus "No awards for this match" (they're worked out once a match completes);
  - the bare spinner is now `Skeleton.List`.
- **Empty tabs** ("Play hasn't started yet", "No notable moments yet") are `EmptyState` with a line on what will
  appear there.
- **Tokens:**
  - the live badge's and the extra-ball chip's raw rgba are now `tintDanger`, and the WATCH button's `#E11D48` is
    `DS.live`;
  - WhatsApp's brand green on the share button is kept and marked;
  - the off-scale sizes (11.5, 12.5, 13.5, 19) are on the type scale. Distinct sizes went from 13 to 9, and no
    spinners remain.
  - The celebration overlay's white-on-colour badge and the shadows are deliberate and stay.
- **Not checked in the simulator:** see the expired-session bug below, which blocks every signed-in screen on the
  test device.

**25 Nov 2026 — Expired sign-ins** (`services/LegendsApi.js`, `App.js`):
- **Bug: an expired sign-in was never handled.** Tokens last 7 days (`backend/src/lib/auth.js`). After that the app
  still opened "signed in", every personal request got 401, and the result was "Couldn't load" everywhere, no
  unread badges, and no way back to Login. Public content (the feed) still loaded, so it just looked broken.
- **Fix:**
  - `LegendsApi.request` watches for a 401 on a request that carried our token (outside `/auth/*`, where a wrong OTP
    is also a 401) and calls a handler once. `onSessionExpired(fn)` registers it, and a fresh `setToken` re-arms it.
  - App.js's handler does the same clean-up as Log out: unregister push (best effort), clear the token, the current
    user, the unread counts and the player-setup flag. It then resets to Login with a toast: "Signed out — For your
    security, please sign in again."
- **Checked in the simulator:** the test device, whose sign-in had expired, relaunched straight onto Login with the
  toast. Both bundles build.
- **Sliding session (same day), so active users stay signed in:**
  - backend `POST /auth/refresh` (`routes/auth.js`, behind `authMiddleware`) re-reads the user and returns a fresh
    7-day token;
  - the app's `legendsApi.refreshSession()` calls it on launch and on return to the foreground when the token is
    over a day old (read from its `iat`);
  - so anyone who opens the app at least weekly is never signed out, and a week away still means signing in again.
  - No migration is needed.
  - Tested against the local API: a 3-day-old token returns 200 and a new 7-day token for the same user; an expired
    token, a deleted user and no token all return 401. `npm test` is 123/123.
  - **Needs the backend deploy.** Until then the app's refresh gets a 404 and quietly keeps the current token.

**25 Nov 2026 — Toss & lineup** (`screens/TossLineupScreen.js`):
- **The audit's "15 raw colours" were all the bat-flip illustration** (willow, grain, grip). They're real-world
  art colours, the same in every theme like the ball art, so they're now one named `BAT` palette, documented and
  marked for the guard, rather than theme tokens. The app's count went from 83 to 76.
- **Nothing else needed fixing.** The screen already had a squad skeleton, a failed state with retry, radio and
  checkbox roles, labelled captain and keeper toggles, and a flip that respects Reduce Motion.
- **Not checked in the simulator:** it's reached by creating a match, which writes to production.

**25 Nov 2026 — Tournament detail, colours and the Stats spinner** (`screens/TournamentDetailScreen.js`):
- **Team avatars** were a hard-coded `#0a5227`, the *light* theme's accent green, on every theme. They're now
  `DS.limeDark`, the deep green each theme defines, and white initials still read on it.
- **Dead styles removed:** `orangeLead` and `purpleLead` were defined and never used.
- **The Stats tab's spinner is now `Skeleton.List`**, shaped like the leaderboard rows.
- **The modal backdrop's raw rgba is now `DS.overlay`.**
- **Kept on purpose, and marked:** the black gradient that keeps text readable over the cover photo, and the frosted
  white chip on it. Both sit on a photo, so they don't follow the theme. The shadows' `#000` stays too.
- **App-wide:** hard-coded colours 76 → 73, and spinners now 10.
- **Not checked in the simulator:** the test device is signed out since the expired-session fix, and signing in
  needs the user's phone and code.

**25 Nov 2026 — Statistics, the last label under 11pt** (`screens/StatisticsScreen.js`):
- The headline stat labels were 10pt and are now `type.micro` (11pt).
- **App-wide, text below 11pt is 3, all in the dev-only Ball Lab, which is exempt.** Every user-facing screen is now
  at 11pt or above.
- The always-black "island" notice stays black on purpose, as its comment says.

**25 Nov 2026 — Live-scoring sheets: button roles** (`screens/scoring/*`, signature screen, so the look is
unchanged):
- **Screen readers couldn't tell what was tappable.** The wicket, run-out, runs, player, dropped-catch, over-complete,
  match and rain sheets had 91 touchables with no `accessibilityRole`. Their visible text ("caught", "lbw",
  "Cancel") was read aloud, but never as a button.
  - Every touchable in `screens/scoring/` now has `accessibilityRole="button"`, 91 added.
  - The audit's label count barely moves, because it counts labels rather than roles.
- **WhatsApp's brand green** on the share button is now a named `WHATSAPP_GREEN`, marked for the guard.
- **Still to do here:** selected states on the choice chips (who took the catch, which batter is out) so VoiceOver
  says "selected"; and `scoring/styles.js` still holds 17 distinct font sizes.
- **Not checked in the simulator:** scoring needs a live match, and the test device is signed out.

**25 Nov 2026 — Daily quiz** (`screens/QuizScreen.js`):
- **It promised rewards that don't exist:** "Top 10 — 100 points, Top 50 — 50, everyone 10". The server
  (`routes/quizzes.js`) gives 10 points per correct answer and your rank among today's players, so the card is now
  "Scoring: 10 points for each correct answer, and your rank among everyone who played today."
- **Bug: double submit.** The timer reaching 0:00 and a Submit tap could both submit, which saves two results.
  A ref now lets only one through (it re-arms if the submit fails), and Submit shows a spinner while it saves.
- **A failed load read "No quiz today".** It's now "Couldn't load today's quiz" with Try again, while "No quiz
  today" says when to come back.
- **Difficulty colours:** Easy, Medium and Hard used fixed hex picked for the dark theme. They're now `success`,
  `warn` and `dangerTxt`.
- **Screen readers:** the answers are radios ("B: Sachin Tendulkar", checked); the progress reads "Question 3 of 10,
  2:14 left"; Previous, Next and Start are buttons, with disabled and busy states.
- **Not checked in the simulator:** the test device is signed out.

**25 Nov 2026 — Video Analysis** (`screens/VideoAnalysisScreen.js`):
- **Already honest:** a "not built yet" page with the plan, plus a link to the real shot analysis. So this is a
  styling pass only.
- **Changes:**
  - all text is `AppText` (5 raw sizes gone);
  - `lime + '22'` / `'1F'` are now `tintAccent`, and `faint` is now `border`;
  - spacing and corners are on tokens;
  - the section titles are headers, and each planned row reads as one element.

**25 Nov 2026 — Pavilion** (`screens/PavilionScreen.js`, signature screen, so the layout is unchanged):
- **Screen readers couldn't tell which tab was on.** The section pills, the segment tabs and the underline tabs now
  have `tab` roles with a `selected` state, inside `tablist` containers.
- The underline tabs' raw 12pt is now `type.caption`, and the touched padding is on tokens.
- This closes the audit's list of large screens not yet reached.

**25 Nov 2026 — Type and radius sweep** (71 files under `screens/`, `components/` and `sports/*/screens/`):
- **Font sizes:** 35 distinct raw values became tokens.
  - Every `fontSize: N` (762 of them) is now `typeScale.<role>.fontSize`, snapped to the nearest step of the type
    scale (11 · 12 · 13 · 14 · 15 · 16 · 18 · 20 · 24 · 28 · 34 · 44, ties up).
  - Anything under 11 went to 11, the floor. Where a style set its own `lineHeight` and the size grew, the
    lineHeight grew with it (13 places), so nothing clips.
  - Two display numerals above the scale are named constants instead: the stat hero `BIG_NUMERAL` 56, and the hero
    avatar's `AVATAR_INITIAL` 92.
- **Corner radii:** 37 distinct raw values became tokens. Every `borderRadius: N` (634) is now `radiusScale.*`:
  - a radius of half the width or height is a circle or pill, so it became `radiusScale.full` (235 of them);
  - the rest snapped to xs 4, sm 8, md 12, lg 16, xl 20 or xxl 28;
  - one deliberate `0` stays.
- **Imported as `typeScale` / `radiusScale`,** because the create kit already uses the names `TYPE` and `RADIUS`.
- **Left exact:** the burned-in score bar, the ball art, Ball Lab and the camera UI, which are drawn to the pixel.
  `ux:audit` now counts them on their own line and leaves them out of the distinct totals.
- **Header unread badge:** it grew from 17 to 19pt (minimum widths 19/26/32) so the 11pt digits fit.
- **Result:** distinct raw font sizes 35 → 0, distinct raw radii 37 → 1, and text under 11pt 3, all in exempt art.
  Lint shows 0 errors, both bundles build, and Login is unchanged on the simulator.
- **Known:** `ui:guard` reports 44 colour errors on lines this sweep touched. They're old white-on-colour and black
  "island" colours, not new ones, and they belong to the hard-coded-colour item (69 left).
- **Not checked by eye:** signed-in screens, because the test device is signed out.

**25 Nov 2026 — Hard-coded colour sweep** (35 files, plus targeted fixes):
- **New `fixed` set in `theme/tokens.js`** for colours that are the same in every theme on purpose: `shadow`,
  `white`, `black`, `whatsapp`, `whiteA(a)` and `blackA(a)`. It's for shadows, text on photos and saturated hero
  cards, and scrims.
  - 135 raw values were replaced mechanically: 33 shadows, 36 whites, 12 blacks, 52 translucent
    whites and blacks, and 2 WhatsApp greens.
  - They render identically; the change makes the intent explicit.
- **Real fixes:**
  - avatar fallbacks in TeamStats used the light theme's `#0a5227` on every theme; they're now `DS.limeDark`;
  - the Go Live icon's raw `#ff4d4d` is now `DS.live`;
  - the dock's idle `#9aa1af` is now `DS.textSecondary`;
  - removed dead `DS.live || '#EF4444'` and `c.blueDeep || '#0041c8'` fallbacks, whose tokens always exist.
- **Named and marked, not themed, because they're designs:** the career card's green and gold, the team hero
  gradient, the milestone card, the in-app video player's dark chrome (`PLAYER`, like the camera UI), and the feed
  avatar fill, which is set in data mapping where no theme is in scope. The Explore tile accents, the cap colours
  (orange, purple, green) and the bat art were already named.
- **Result:**
  - hard-coded colours in screens 69 → 8, all the named bat art (target ≤ 20 ✓);
  - the camera UI and Ball Lab (23) are now reported on their own line;
  - `ui:guard` errors 44 → 0, lint shows 0 errors, and both bundles build.

**25 Nov 2026 — List states sweep** (Grounds, Scout, Team stat leaderboard, My sports, Rummy home):
- **Scoped to real lists.** Most screens without `EmptyState` or pull-to-refresh are forms (edit screens, Start match,
  Payout setup, Rummy new game) or live screens (scoring, chat, Go Live), which need neither. The real data lists
  with a gap were these five.
- **Bug: three lists showed a failed load as empty.**
  - Grounds said "No grounds yet — add the first one";
  - Scout said "No listings yet — post the first one";
  - the team stat board said "Nobody on this board yet".
  - Each now shows `cloud-off-outline` with Try again, and rows already on screen stay.
- **Empty states:** Grounds' (browse and admin) are now `EmptyState`, keeping their wording. Scout's rich empty
  state (hidden listings, post a listing) stays as it is.
- **Pull-to-refresh** was added to the team stat leaderboard, My sports and Rummy home.
- **Audit:** screens with an EmptyState 42 → 44, and with pull-to-refresh 27 → 30. The rest of the 77 aren't lists.
- **Checked:** lint shows 0 errors, the guard is clean, and both bundles build. **Not checked by eye:** these are
  signed-in screens.

**25 Nov 2026 — Scoring sheets: selected states** (`screens/scoring/*`):
- **Choices now announce which option is chosen.** 13 choice buttons get `accessibilityState={{ selected }}`, taken from
  the same condition that applies their highlight style, so what's announced always matches what's drawn:
  - the fielder and player pickers (catch, run-out, retired, new batter or bowler);
  - caught-and-bowled and keeper;
  - retired hurt or out;
  - the run-out delivery, runs completed and run type;
  - the dismissal or end reason.
- **"Direct hit" is a checkbox** (a toggle, not a choice). Sunlight mode was already a switch with its state.
- **"End the innings" confirm** now reports itself disabled until a reason is picked, with a hint ("Pick a reason
  above first").
- **Not checked by eye or with VoiceOver:** scoring needs a live match and a signed-in device.

## App-wide audit — 25 Nov 2026 (after the P1–P3 pass)

`npm run ux:audit`, `npm run ui:contrast`, eslint, and a sweep for routes nothing navigates to.

| Measure | Now | Target |
|---|---|---|
| Raw inputs without keyboard handling | **0** | 0 ✓ |
| Icon-only buttons without a label | **0** | 0 ✓ |
| WCAG AA contrast pairs (3 themes) | **all pass** | all ✓ |
| Lint errors | **0** (4,910 style warnings) | 0 ✓ |
| Text below 11pt | 9 (SignUp 5 — dead, Ball Lab 3 — exempt, **Statistics 1**) | 0 |
| Hard-coded colours in screens | 86 (GoLive 14 + Ball Lab 9 exempt; **TossLineup 15**, TournamentDetail 9, Scorecard 8) | ≤ 20 |
| Spinners in screens | 12 (TeamProfile 4, Profile 2; several are in-button / upload spinners, which is fine) | lists use skeletons |
| Distinct font sizes / corner radii | 37 / 37 | ≤ 12 / ≤ 8 |
| Screens with an EmptyState / pull-to-refresh | 41 / 27 of 79 | every list screen |

**Dead screens found:**
- `SignUpScreen` and `MobileVerificationScreen` (auth stack). Nothing opens SignUp, because phone + OTP login on
  LoginScreen creates accounts itself, and MobileVerification is reached only from SignUp. Both are unreachable.
  SignUp also accounts for 5 of the 9 sub-11pt texts.
  **Removed the same day:** both files and their routes are gone, and `OtpInput` (still used by Login) lost its
  stale comment. Both bundles build, and Login renders on a signed-out simulator. Text below 11pt is now 4 (Ball Lab
  3, which is exempt, plus Statistics 1), and the audit covers 77 screens.
- `ClubProfile` is unreachable too, skipped by decision (see above).

**Largest screens the pass hasn't reached:**
- Scorecard (3,131 lines; most of the stray font sizes and radii);
- the live-scoring sheets in `screens/scoring/` (ScoringScreen keeps its signature look);
- TossLineup (the most raw colours);
- Quiz, Video Analysis and Pavilion.

**Blocked outside the app:** the backend deploy. Bookings, payments, badges (`/badges/mine`), the scorer board, team
profiles (D-Vigo-S XI fails on production) and the duplicate "Match finished" fix all wait on it.

### Landscape scoring — 27 Nov 2026
Decision 4 (§10) settled: the live scoring screen turns sideways for a phone on a tripod at the boundary. Every other
screen stays portrait.
- **Orientation:** `react-native-orientation-director` 3.1.0 (a New Architecture TurboModule). Info.plist now allows
  landscape. `AppDelegate.mm` starts the window portrait-only and asks the library what's allowed
  (`supportedInterfaceOrientationsForWindow`). Android's manifest stays `portrait`; the library's
  `requestedOrientation` overrides it at runtime, and `MainActivity.onConfigurationChanged` forwards rotations to it.
- **Which screen:** `utils/useScoringOrientation.js` unlocks only while Scoring is focused and locks portrait again on
  blur (Scorecard, Go Live, back). With no choice made, the screen turns with the phone. The rotate button on the
  scoreboard (`IconButton`, "Turn to landscape" / "Turn to portrait") locks it either way and remembers the choice on
  the phone (`scoring.orientation`), so it works with auto-rotate off. Go Live is unchanged: its UI is portrait, and
  the stream follows the device sensor as before.
- **Layout:** two columns (`useWindowDimensions`). On the left, the scoreboard and the crease panel; on the right,
  extras, the run pad, WICKET and More options. `ScoringBody` now splits into `CreasePanel` and `ScoringControls`, and
  portrait stacks them exactly as before. `landscapeStyles()` in `scoring/styles.js` layers the safe-area insets over
  the portrait styles: the notch side, the top in place of the 42pt status-bar padding, and the home indicator. The
  only change in portrait is the rotate button in the top bar.
- **Sheets:** `components/SheetModal.js` replaces `Modal` in the scoring sheets and in Stream, Awards,
  Ball Intelligence and Innings break. Without it, iOS would turn a landscape screen back upright whenever a sheet
  opened. In landscape the sheet is centred (at most 640pt wide) and scrolls when it's taller than the ~400pt screen.
  In portrait it renders what `Modal` did. A sheet that already scrolls inside a % height passes `scroll={false}`.
- **Not checked:** the landscape scoring layout on a live match. The simulator is signed in to a real account and had
  no QA match in progress, so the layout was checked by reasoning only. Android hasn't been run on a device either,
  only compiled. A phone with system rotation lock on still turns with the rotate button. That's the intent, but
  check it on a real iPhone.

### My Stats by ball type — 28 Nov 2026
- **Bug:** Leather, Tennis and Box Cricket always showed an empty career. The screen picked `stats.leather` (etc.)
  out of the overall response, and the server never computed those.
- **Fix:**
  - `playerCareer(player, ids, { ballType })` filters every query by `Match.ballType`: batting, bowling,
    fielding, dismissals, partnerships, appearances, season matches, recent form and awards.
  - `/users/me/stats` and `/users/me/shots` take `?ballType=leather|tennis|indoor` and echo the type they used.
  - Each Pavilion page fetches its own ball type.
- **Rule:**
  - Overall = every match, plus the upload marked Overall.
  - A ball type = only that ball's matches, plus that ball's own upload.
  - Typed uploads are never added to Overall, so nothing counts twice.
- **Checked on live data:** for players without uploads, Leather + Tennis + Box + untyped matches equals Overall.
- **Before the deploy:** the live API ignores `?ballType=`. The app sees the missing echo and shows the typed pages
  as empty rather than passing off the overall career as leather. Typed numbers appear once the backend is deployed.
- `getUserStats` used to answer success with zeros on a failed request, so a dropped connection showed an empty
  career. It now fails, and the screen shows "Couldn't load your stats" with Try again.

### App font: Archivo — 27 Nov 2026
- **Archivo replaces Selawik.** Selawik is a stand-in for Windows' Segoe UI. Archivo is the font the original
  "Kinetic Athlete" design specified: athletic, readable at small sizes, with tabular figures for scores.
- **Four faces** from the foundry's official repo (OFL 1.1, about 754 KB): weights up to 500 use Regular, 600
  SemiBold, 700 Bold, and 800 and above ExtraBold. Headings that ask for 800/900 are now truly heavy.
- **Wired in the patch** for Text and TextInput, Android `res/font/archivo.xml`, iOS `UIAppFonts` and bundle
  resources, and the theme's typography names. Selawik's files are removed.
- **Not bundled:** Anton, the design's display face for big moments, an optional follow-up.

### Screen-reader roles — 27 Nov 2026
- **Before:** 159 of 540 tappables had no `accessibilityRole`. VoiceOver and TalkBack read their text but never said
  "button".
- **The fix:**
  - Shared wrappers first: AnimatedPressable, PressableScale, GradientButton, PlayerAvatar.
  - SegmentedControl and FilterTabBar are now a tablist with tabs that report selected.
  - A script handled the rest. Twelve chips and segments report `selected`, taken from the same condition that
    highlights them. Booking enabled is a switch, and the abandoned-match row is a checkbox.
- **Real bug found:** Explore's sheet, Transfer scorer and the Grounds submission sheet each sat inside a
  touchable used only to swallow taps. Touchables are accessible by default, so the whole sheet read as one element
  and you couldn't reach the tiles inside. Those containers, and backdrops that wrap a sheet, are now
  `accessible={false}`. A backdrop that's only a backdrop is a "Close" button.
- **Guard:** `ui:guard` now warns ("no-role") on a new touchable with no role.
- **Not checked:** not tried with VoiceOver on a device. The simulator tool can't read the accessibility tree.

### Selawik weights — 27 Nov 2026
- **The problem:** only Selawik Regular was bundled, so every weight drew the same.
- **The fix:** added Semibold and Bold from Microsoft's official v1.01 release (OFL 1.1). Weights up to 500 use
  Regular, 600 uses Semibold, and 700 and above use Bold. Three steps, not nine, so the mix of 300s and 900s across
  screens still looks even. Headings, buttons and scores stand out again.
- **iOS also needed a bundle fix:** the font files have to be in the app target's resources. Regular had never been
  there either (fixed earlier the same day).

### Explore without duplicates — 27 Nov 2026
- **Removed from Explore:** "Ground Booking" and "Find players". Pavilion already has both, as Grounds and as Scout.
- **Screens deleted:** `GroundBookingScreen` and `FindPlayersScreen`, and their routes.
- **Links moved:** My bookings' "Find a ground" / "Book a ground" and Premium's two rows now open
  `Pavilion` with `{ tab }`.
- **Pavilion now honours a `tab` param.** It used to be ignored, so Profile's "My Stats" link opened whichever tab
  you'd used last. A named tab wins over the remembered one.

### Last polish — 26 Nov 2026
- **Spinners:** all 11 left are inline: upload overlays, a connecting badge, button busy states. None loads a list,
  so none needs a skeleton.
- **Pull to refresh:** added to Match stats and Product detail. A finished match stops polling, so a pull is how you
  see a late correction. A failed pull keeps what's on screen and shows a toast.
- **Ground detail:** a dropped connection used to say "Ground not found" with no way to retry. It now shows
  "Couldn't load this ground" with Try again. A real 404 still says not found.
- Ground detail has no pull to refresh, on purpose: its parallax hero needs `bounces={false}`.
- Chat and the Quiz answer list are the only FlatLists without pull to refresh, and neither needs it.
- The audit's 44/77 (EmptyState) and 32/77 (refresh) count forms and sheets too. Every screen that loads a list from
  the API now has both.

## 6. Screen by screen

Effort: **S** a day or less · **M** 2–3 days · **L** a week. Priority: **P1** most-used or most broken · **P2** next ·
**P3** later. "Today" figures come from `npm run ux:audit`.

### A. Getting in

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| Splash (`components/SplashScreen.js`) | Animated brand intro | Keep. Cap it to about 1.2 s and skip it on a warm start; under Reduce Motion, fade only. | S | P3 |
| SportPicker | Signature honeycomb with fisheye and inertia (871 lines); no alternative for VoiceOver or Reduce Motion | Keep the identity. Add an accessible list mode, a haptic tick as a sport centres, and START as the primary Button. | M | P2 |
| Login | 15 hard-coded colours, 11 font sizes | Tokens and `AppText`; one Button; errors shown under the field. | M | P2 |
| MobileVerification | OTP entry, one spinner | OTP autofill (iOS one-time code, Android SMS Retriever); auto-advance; resend countdown; a gentle shake for a wrong code. | M | P1 |
| SignUp | 9 font sizes | `TextField` and inline validation; a step indicator ("1 of 3"). | S | P2 |
| PlayerSetup | 2 spinners, 10 font sizes | Skeleton; step indicator; role choices as Chips. | S | P2 |

### B. Home, feed and inbox

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| Cricket feed (`components/FeedShared.js`, 1,573 lines) | Match rail plus player feed; 3 unlabelled icon buttons | LIVE matches lead the rail with a pulsing StatusPill. Post cards get a fixed media ratio and double-tap to like (heart burst and haptic). Skeletons for rail and posts; comments in the Sheet primitive; labels on icon buttons. | M | P1 |
| SportFeed (same file; every other sport) | Per-sport theme from the registry | Built from the same cards, so the cricket feed's polish lands once for 18 sports. | S | P1 |
| Home (legacy dashboard, 761 lines) | Still reachable as the `Home` route, alongside the feed | Decide: retire it into the feed, or keep it as a "Dashboard" entry. Running two homes is the duplicate the brief rules out. | S | P2 |
| PostsList | 0 labels | PostCard primitive; empty and failed states. | S | P3 |
| Notifications | Spinner; 0 labels | Grouped Today / This week; unread dots; swipe to clear; every row opens its target; skeleton. | M | P2 |
| Chats | Spinner | Last-message preview, unread badges, swipe actions, skeleton. | S | P2 |
| Chat (797 lines) | Keyboard handled; no motion | Messages grouped by sender and time; delivered / read; image bubbles; composer sticks to the keyboard; haptic on send. | M | P2 |
| NewsFeed | 0 labels | Hero story card then a list; fixed image ratio; reading time. | S | P3 |

### C. Starting and scoring a match (signature)

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| StartMatch (create-match sheet, 1,236 lines) | 2 spinners | Sheet and form primitives; sticky Create; a step strip (Create · Toss · Openers · Score) that carries through the next screens. | M | P1 |
| MatchSetup (other sports) | 1 spinner, 0 labels | Same visual language as StartMatch; labels. | S | P2 |
| TossLineup (992 lines) | Player search with no keyboard handling; 16 hard-coded colours; 10 uses under 11pt | Keyboard handling; the step strip; squad rows as ListRow with checkmarks; a sticky selected count; no text under 11pt. | M | P1 |
| Scoring (4,543 lines) | The core. Big run pad; 115 tappables with 20 labels; 9 native alerts; 15 uses under 11pt | Keep the layout. 11pt floor, and text-scaling caps on the pad. Label every icon control. Multi-option alerts become sheets; destructive confirmations stay. Haptics per ball (success) and on wickets (warning). First, split the file into components with no behaviour change, so the polish is safe to make. | L | P1 |
| SportScoring (other sports, 931 lines) | 15 uses under 11pt | Same tokens and pad primitives as cricket. | M | P2 |
| Innings break (`components/InningsBreakScreen.js`) | Full-screen break | Summary Card and a primary "Start 2nd innings" Button. | S | P2 |
| BallLab | 9 hard-coded colours | Tokens. | S | P3 |
| ScorerBoard | 0 labels | ListRow and rank badges. | S | P3 |
| GoLive (phone streaming) | Camera UI uses fixed dark colours on purpose | Keep the fixed dark camera UI. Controls rotate with the phone when held sideways; the setup sheet moves to tokens. | S | P2 |

### D. Following a match

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| Scorecard (3,084 lines) | Spectator centre; 23 uses under 11pt (the most in the app); 3 labels on 16 tappables | Score header collapses from big to a compact sticky bar on scroll. Tabular numerals; 11pt floor; labels. LIVE / REPLAY video as a card under the header. | M | P1 |
| LiveVideoModal | New in-app player | Later: a mini player that keeps playing while you move between tabs. | M | P3 |
| MatchStats (other sports) | No labels | Tokens; empty states. | S | P3 |
| MatchInsights | 0 labels | Charts on the token palette; empty-state copy. | S | P3 |

### E. Matches and tournaments

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| MyMatches (Cricket tab → Matches, 827 lines) | LIVE sorted below finished; about 3 cards per screen; floating "+" covers the live card; hard-coded greys | "Live now" section first. A compact two-row card shows 5–6 per screen. The floating "+" goes (the dock creates). Greys become tokens. | M | P1 |
| Tournaments (876 lines) | 22 hard-coded colours | Card with banner and StatusPill (Registering · Live · Completed); filters as chips. | M | P2 |
| TournamentDetail (2,212 lines) | 24 hard-coded colours; 14 uses under 11pt; no pull-to-refresh | Collapsing banner header; tabs Overview · Fixtures · Points · Stats; points table with a sticky team column; sticky Register / Pay; pull-to-refresh. | L | P1 |
| Tournament (create / manage, 1,113 lines) | 3 native alerts | Form primitives; a review step before publishing. | M | P2 |

### F. Teams, players and profile

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| Profile ("You", 712 lines) | A second floating action bar above the dock; Log out next to Share | Actions move into the header (Share, Edit) and a menu. Log out moves to Settings with a confirmation. Stats become tappable cards. | M | P1 |
| PlayerProfile | Fine | Shares a ProfileHero component with Profile. | S | P2 |
| EditPlayerProfile | 12 inputs, no keyboard handling, 0 labels | Form primitives, keyboard handling and the unsaved-changes guard. | M | P1 |
| TeamProfile (1,457 lines) | **8 spinners** (the most) | Skeletons; collapsing header with the team logo; members as ListRow. | M | P2 |
| TeamManagement | 15 hard-coded colours | Tokens; ListRow with swipe actions for roles. | M | P2 |
| EditTeamProfile | — | Form primitives. | S | P3 |
| ClubProfile | Input with no keyboard handling; 2 spinners | Keyboard handling; skeleton. | S | P3 |
| FollowList | 0 labels | ListRow with a Follow button. | S | P3 |
| FindPlayers | 11 hard-coded colours | SearchBar with debounce and recent searches. | S | P2 |
| MyCricket / MySports | Small screens | One set of stat cards, shared with My Stats. | S | P3 |
| TeamStatLeaderboard | 10 colours, 11 font sizes | A Leaderboard primitive shared with Rankings. | S | P2 |
| BadgeDetail | Its filter link lands on a placeholder | Badge art and share; build the filter or remove the link. | S | P3 |
| Historical stats (Source · Question · Upload · Success) | Four short screens | One layout and a step indicator. | S | P3 |

### G. Pavilion tab

The tab is `PavilionScreen` hosting four screens as sections: My Stats (`MyPerformanceScreen`), Rankings
(`StatisticsScreen`), Scout (`LookingForScreen`) and Grounds (`GroundsScreen`).

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| Pavilion shell | Four filter levels before content: section pills, Players/Teams, Wins/Win %/Runs, Everywhere/city | Section pills plus one segmented control; the rest in a filter sheet with a count badge; sticky search. | M | P1 |
| Rankings (`StatisticsScreen`, 1,240 lines) | 38 hard-coded colours: the pastel podium (`#fef08a`, `#e2e8f0`, `#fed7aa`) and a chart palette; it glares on the dark theme | Podium in medal accents on dark surfaces; palette as tokens per theme, sunlight included; a Leaderboard primitive shared with TeamStatLeaderboard. | M | P1 |
| My Stats (`MyPerformanceScreen`) | Small | Stat cards shared with MyCricket / MySports. | S | P2 |
| LookingFor (Scout, 1,489 lines) | 2 spinners | Card primitive; filter sheet; skeleton. | M | P2 |
| Grounds (1,501 lines) | Map and list; 16 hard-coded colours | Map / list as a segmented control; the list as a bottom sheet over the map (the Maps pattern). | M | P2 |

### H. Explore services

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| GroundBooking | 1 label | A calendar strip for dates; slot chips with prices; sticky total and Book. | M | P2 |
| GroundDetail | 13 hard-coded colours; 2 spinners | Photo carousel header; amenity chips; sticky Book; skeleton. | M | P2 |
| MyBookings / OwnerBookings | New; status pills | A status timeline (requested → confirmed / paid); swipe to cancel with confirmation. | S | P2 |
| PayoutSetup | New | Trust copy; masked UPI display; a success state. | S | P3 |
| Coaching / Umpires | 2 spinners each | Directory card primitive; skeleton; filters. | S | P3 |
| MarketPlace | Search only | Two-column grid of cards with a fixed image ratio; SearchBar. | M | P3 |
| ProductDetail | — | Image carousel; sticky "Contact seller". | S | P3 |
| CreateProduct | 4 inputs, no keyboard handling | Form primitives, keyboard handling and an image grid picker. | S | P2 |
| Quiz | "Quiz result" opens a placeholder | Build the result screen: score, streak, share. | S | P2 |
| Premium | Doesn't charge yet | An honest "coming soon" comparison. | S | P3 |
| VideoAnalysis | Honest "coming soon" | Leave as is. | — | — |
| PlaceholderScreen | 8 routes; 2 reachable, 6 never used | Build the 2 reachable ones (Quiz result, Badge filter); delete the 6 dead registrations. | S | P1 |

### I. Other sports

| Screen | Today | Plan | Effort | Priority |
|---|---|---|---|---|
| SportFeed, SportScoring, MatchStats | Covered in B, C and D | Land with the cricket work through the shared primitives. | — | — |
| Rummy (Home · NewGame · Game) | Inputs with no keyboard handling on Home and NewGame | Keyboard handling; score grid with a sticky header row. | S | P3 |

Sheets (`BallIntelligenceSheet`, `MatchAwardsModal`, `StreamSheet`, `TransferScorerSheet`, `StatsFilterSheet`) move
onto the Sheet primitive as their screens are touched.

---

## 7. Roadmap

Rough sizes, one developer, each phase shippable on its own:

| Phase | What | Rough size |
|---|---|---|
| 0 | Foundations: tokens, `AppText`, primitives, guard, theme QA | ~1 week |
| 1 | App-wide patterns: one create action, live first, filters, forms, placeholders | 1–2 weeks |
| 2 | Most-used screens: Cricket feed, Matches, Scoring, Scorecard, Profile, Pavilion | ~2 weeks |
| 3 | Tournaments, teams and players, statistics | ~2 weeks |
| 4 | Explore services, other sports, getting in | 1–2 weeks |
| 5 | Sweeps: accessibility and text size, performance (lists, images, the 0.8 MB ball PNGs), light and sunlight parity | ~1 week |

Every phase ends the same way:
- re-run `npm run ux:audit`;
- take before/after screenshots in all three themes, on a small iPhone, a large iPhone and an Android phone;
- run a VoiceOver / TalkBack pass on the screens it touched.

---

## 8. Definition of done (per screen)

Taken from the brief.

- Every button, link and menu item does something; no dead ends and no placeholder destinations.
- Loading shows a skeleton, empty shows an `EmptyState`, and failure shows a retry. A failed refetch keeps the rows already on screen.
- Forms: keyboard never covers the field being typed in; validation appears under the field; the unsaved-changes guard is on.
- Only tokens: no raw colours, font sizes, spacing or radii, apart from documented exceptions.
- Touch targets at least 44pt / 48dp; every icon-only control labelled; text contrast at least 4.5:1.
- Readable at the largest text size, with no clipped scores.
- Correct in dark, light and sunlight.
- Motion respects Reduce Motion; haptics only where they mean something.
- Business logic untouched: backend tests pass, and scoring and payments are re-checked on a QA match.

## 9. Guardrails

- **Preserve behaviour.** Refactors that split big files (Scoring, Scorecard) come first and change nothing visible.
- **No new UI kit.** Stay on React Native 0.75 plus Reanimated, `@gorhom/bottom-sheet`, the blur view and SVG. A kit
  would mean redesigning everything at once, which the brief rules out.
- **Signature screens keep their identity:** Arena picker, Scoring, Scorecard, the ball dock, Go Live.
- **Android:** this Mac has no Android SDK or JDK on the path, so Android changes need a compile on another machine
  before they count as done.

## 10. Decisions for you

1. **Create button:** make the dock's centre button the only create action (recommended), or keep the header "+" too?
2. **Legacy Home dashboard:** retire it into the feed, or keep it as a separate "Dashboard"?
   **Settled 25 Nov 2026: there's nothing legacy to retire.** The `Home` route is `HomeScreen`, the dock's
   Cricket / My-Sport tab (`MyCricketStack` opens on it), with its Matches, Teams and Tournaments segments. The
   feed's "See all" and a finished event-sport match open it too. It stays. What's left is modernising its own shell
   (11 raw font sizes, 2 raw colours, 4 spinners in `ux:audit`); its card list, Teams and Tournaments are done.
3. **Brand fonts:** Archivo and Anton (both under the free Open Font License) aren't bundled, so heavy system fonts
   stand in for them. Bundling them is the biggest single "premium" step, and costs a few hundred KB.
4. **Landscape scoring:** support the phone held sideways on the scoring screen (a tripod at the boundary), or stay
   portrait-only? **Settled 27 Nov 2026: landscape on the scoring screen only** (see "Landscape scoring" above).
5. **Order:** start with Phase 0 foundations (recommended), or go straight to the Phase 1 visible fixes (dock gap,
   one create action, live first, placeholders) and fold the foundations in as screens are touched?

## Sources

- Apple Human Interface Guidelines — [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars.md), [Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars.md); [WWDC25 session on adopting the new design](https://developer.apple.com/videos/play/wwdc2025/284/); [Apple newsroom, June 2025](https://www.apple.com/newsroom/2025/06/apple-introduces-a-delightful-and-elegant-new-software-design/)
- Material 3 Expressive — [Android developers: design language](https://developer.android.com/design/ui/wear/guides/get-started/design-language); [9to5Google: Android 16 redesign](https://9to5google.com/2025/05/13/android-16-material-3-expressive-redesign/); [Android Authority: what changes](https://www.androidauthority.com/google-material-3-expressive-features-changes-availability-devices-3556392)
- Accessibility — [Deque: touch target size (iOS)](https://docs.deque.com/devtools-mobile/2025.7.2/en/ios-touch-target-size), [(Android)](https://docs.deque.com/devtools-mobile/2025.7.2/en/android-touch-target-size); [MDN mobile accessibility checklist](https://developer.mozilla.org/en-US/docs/Web/Accessibility/Mobile_accessibility_checklist); [Visa: colour and contrast](https://design.visa.com/global-accessibility-requirements/mobile/visual/)
