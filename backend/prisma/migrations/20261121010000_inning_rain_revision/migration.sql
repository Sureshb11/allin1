-- Rain revisions on an innings.
--
-- Additive only: two nullable columns, so every existing Inning row is valid
-- as it stands. oversLimit = the overs this innings was cut to by weather;
-- revisedBy = the rule that set targetScore ("DLS", entered by the scorer from
-- the official ICC calculator). The deployed API ignores unknown columns, so
-- applying this before the new API ships is safe; the reverse is not.
ALTER TABLE "Inning" ADD COLUMN "oversLimit" INTEGER,
ADD COLUMN "revisedBy" TEXT;
