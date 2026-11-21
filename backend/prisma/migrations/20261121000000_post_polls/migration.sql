-- Feed polls.
--
-- Additive only: one nullable column, so every existing Post row is valid the
-- moment this lands and nothing is rewritten. The deployed API's Prisma client
-- doesn't know the column and ignores it, so applying this before the new API
-- ships is safe; shipping the API before this is not (every Post query would
-- select a column that isn't there). Votes need no table — they live in "Like"
-- under targetType 'post_poll_vote', the same way chat poll votes do.
ALTER TABLE "Post" ADD COLUMN "poll" JSONB;
