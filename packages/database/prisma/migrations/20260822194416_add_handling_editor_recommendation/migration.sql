-- AlterTable
ALTER TABLE "review_rounds" ADD COLUMN     "handlingEditorRationale" TEXT,
ADD COLUMN     "handlingEditorRecommendation" TEXT,
ADD COLUMN     "handlingEditorRecommendedAt" TIMESTAMP(3),
ADD COLUMN     "handlingEditorRecommendedById" UUID;
