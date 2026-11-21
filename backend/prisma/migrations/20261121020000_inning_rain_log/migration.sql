-- Rain stoppage log on an innings, for D/L Standard Edition targets.
--
-- Additive only: one nullable JSONB column. { events: [{ balls, wickets,
-- fromBalls, toBalls }] }. The deployed API ignores unknown columns, so this
-- is safe to apply before the new API ships; the reverse is not.
ALTER TABLE "Inning" ADD COLUMN "rain" JSONB;
