-- CreateTable
CREATE TABLE "MatchStream" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'cloudflare',
    "liveInputId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "seconds" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "MatchStream_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MatchStream_liveInputId_key" ON "MatchStream"("liveInputId");

-- CreateIndex
CREATE INDEX "MatchStream_userId_startedAt_idx" ON "MatchStream"("userId", "startedAt");

-- CreateIndex
CREATE INDEX "MatchStream_matchId_idx" ON "MatchStream"("matchId");

-- AddForeignKey
ALTER TABLE "MatchStream" ADD CONSTRAINT "MatchStream_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

