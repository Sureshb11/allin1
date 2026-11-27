-- One row per user per badge (lib/badges.js). UserBadge had 0 rows when this was
-- written, so no duplicates can block the index.
CREATE UNIQUE INDEX "UserBadge_userId_badgeId_key" ON "UserBadge"("userId", "badgeId");
