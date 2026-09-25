-- AlterTable
ALTER TABLE "authors" ADD COLUMN     "academicTitle" TEXT,
ADD COLUMN     "address" TEXT;

-- AlterTable
ALTER TABLE "manuscript_authors" ADD COLUMN     "academicTitleSnapshot" TEXT,
ADD COLUMN     "addressSnapshot" TEXT;
