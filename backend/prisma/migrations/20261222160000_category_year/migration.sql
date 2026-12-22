-- CreateTable
CREATE TABLE "public"."CategoryYear" (
    "categoryId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,

    CONSTRAINT "CategoryYear_pkey" PRIMARY KEY ("categoryId","year")
);

-- CreateIndex
CREATE INDEX "CategoryYear_userId_year_idx" ON "public"."CategoryYear"("userId", "year");

-- AddForeignKey
ALTER TABLE "public"."CategoryYear" ADD CONSTRAINT "CategoryYear_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "public"."Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;
