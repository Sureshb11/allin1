-- Bring-your-own live stream: the link a match is streamed at. Additive, nullable.

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "streamUrl" TEXT;

