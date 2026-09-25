/*
  Warnings:

  - A unique constraint covering the columns `[doi]` on the table `production_records` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[doi]` on the table `published_articles` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "published_articles_doi_idx";

-- CreateIndex
CREATE UNIQUE INDEX "production_records_doi_key" ON "production_records"("doi");

-- CreateIndex
CREATE UNIQUE INDEX "published_articles_doi_key" ON "published_articles"("doi");
