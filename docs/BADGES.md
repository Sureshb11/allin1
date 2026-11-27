# Badges — how each one is earned

Badges are awarded when a cricket match finishes: `PUT /matches/:id` moving to
`completed`, inside the block `claimCompletion` gates, so a re-sent completion
awards nothing twice. Rules: `backend/src/lib/badgeRules.js` (pure, tested in
`backend/test/badgeRules.test.js`). Awarding: `backend/src/lib/badges.js`.

- **Once per user per badge.** A badge the user already holds is skipped. The
  `UserBadge (userId, badgeId)` unique index (migration
  `20261125120000_user_badge_unique`) also stops two matches finishing at the
  same moment from both filing it.
- **Players with accounts only.** A badge goes to `Player.userId`. A scorer-made
  player with no linked account earns nothing.
- **Regular innings only.** Super Over runs and wickets (innings 101+) count for
  nothing.
- **Team cricket only.** Other sports and 1v1 (`participantType: PLAYER`) matches
  are skipped.
- Each new badge sends the holder an in-app notification of type `achievement`
  ("Badge earned: …"), which the app opens on the Badges screen.

Ball accounting is the scorecard's and the MVP's (`lib/deliveries.js`). That
means a legal ball is anything except a wide, no ball, penalty, retirement or
dead ball. Runs off the bat include no-ball runs and exclude byes and leg byes.

| Badge | Stored description | Rule as built |
|---|---|---|
| First Century | Score your first 100 in a match | 100+ runs off the bat in **one innings** (60 + 50 across a Test's two innings doesn't count). |
| Fifty Club | Score five half-centuries | Career: the player's **fifth innings of 50+** across completed matches. Hundreds count. Only checked in a match where they make a fifty. |
| Hat-trick Hero | Take 3 wickets in 3 consecutive balls | 3 bowler's wickets (not run outs) on 3 consecutive **legal balls by that bowler**. Can span overs, other bowlers' overs and a match's innings. A wide or no ball in between neither counts nor breaks it. |
| Boundary King | Hit 10 fours in a single innings | 10+ deliveries worth exactly 4 off the bat in one innings. All-run fours count too, because the data doesn't separate them. |
| Economy Master | Bowl 4 overs with economy under 6 | At least 24 legal balls in the match, conceding **under** 6 runs an over (exactly 6.00 doesn't count). Wides and no balls are charged to the bowler; byes and leg byes aren't. |
| Sharp Fielder | Take 3 catches in a match | 3+ catches in the match. Caught-behind counts, stumpings don't. A caught and bowled with no catcher recorded goes to the bowler. The catcher is matched by name to the match squad, so a hand-typed substitute isn't credited. |
| Iron Wall | Keep wicket through a full match, no byes | The player marked keeper (`MatchPlayer.isWk`) for their side. That side bowled **5+ overs (30 legal balls)** and conceded **0 byes**. Leg byes don't count against the keeper. Never awarded on an abandoned or no-result match. |
| Match Winner | Win a match as captain | The **winning side's captain** for the match (`MatchPlayer.isCaptain`). The winner is the one the MVP awards read from the result. No winner on a tie, draw or abandonment. |

## Decisions worth a second look

- **Match Winner** follows the stored description ("win as captain"), not Man of
  the Match. To switch, change `winningCaptain` in `badgeRules.js` to read the
  `motm` award.
- **Thresholds I chose.** Iron Wall's 5-over minimum stops a washout earning
  it. Economy Master is per match, not per spell.
- **Backfill:** `node scripts/backfill-badges.mjs` (dry run) / `--write`, run from `backend/`. It awards
  badges for matches finished before awarding shipped. It goes oldest match first through the same
  `awardMatchBadges`, sends no notifications, and skips QA fixture matches. Its dry run on 27 Nov 2026 found
  3 badges for 2 players.
