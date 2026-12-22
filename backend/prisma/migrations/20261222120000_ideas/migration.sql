-- AlterTable
ALTER TABLE "public"."Holding" ADD COLUMN     "isin" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "public"."HoldingTag" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "sector" TEXT,
    "sectorAuto" BOOLEAN NOT NULL DEFAULT false,
    "leaving" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HoldingTag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."IdeaReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "amount" DECIMAL(12,2) NOT NULL,
    "diagnosis" JSONB NOT NULL,
    "ideas" JSONB NOT NULL,

    CONSTRAINT "IdeaReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HoldingTag_userId_ticker_key" ON "public"."HoldingTag"("userId", "ticker");

-- CreateIndex
CREATE INDEX "IdeaReport_userId_createdAt_idx" ON "public"."IdeaReport"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "public"."HoldingTag" ADD CONSTRAINT "HoldingTag_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."IdeaReport" ADD CONSTRAINT "IdeaReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
