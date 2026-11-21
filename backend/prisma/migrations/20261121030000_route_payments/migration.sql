-- Razorpay Route payments.
--
-- Additive: payout fields on User (Razorpay linked-account id/status and a
-- masked label, never the UPI ID itself), status/amount on Booking (existing
-- rows become "requested", which is what they were), and a Payment table.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "payoutAccountId" TEXT,
ADD COLUMN     "payoutLabel" TEXT,
ADD COLUMN     "payoutStatus" TEXT;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "amount" INTEGER,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'requested';

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purpose" TEXT NOT NULL,
    "tournamentId" TEXT,
    "teamId" TEXT,
    "bookingId" TEXT,
    "payerId" TEXT NOT NULL,
    "payeeId" TEXT NOT NULL,
    "payeeAccountId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "transferAmount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "linkId" TEXT NOT NULL,
    "linkUrl" TEXT NOT NULL,
    "paymentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'created',
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_linkId_key" ON "Payment"("linkId");

-- CreateIndex
CREATE INDEX "Payment_tournamentId_teamId_idx" ON "Payment"("tournamentId", "teamId");

-- CreateIndex
CREATE INDEX "Payment_bookingId_idx" ON "Payment"("bookingId");

-- CreateIndex
CREATE INDEX "Payment_payerId_idx" ON "Payment"("payerId");

