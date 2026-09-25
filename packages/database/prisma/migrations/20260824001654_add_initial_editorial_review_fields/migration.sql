-- AlterTable
ALTER TABLE "editor_assignments" ADD COLUMN     "initialEditorialRationale" TEXT,
ADD COLUMN     "initialEditorialRecommendation" TEXT,
ADD COLUMN     "initialEditorialRecommendedAt" TIMESTAMP(3),
ADD COLUMN     "initialEditorialResolution" TEXT,
ADD COLUMN     "initialEditorialResolutionRationale" TEXT,
ADD COLUMN     "initialEditorialResolvedAt" TIMESTAMP(3),
ADD COLUMN     "initialEditorialResolvedById" UUID,
ADD COLUMN     "initialReviewStartedAt" TIMESTAMP(3);
