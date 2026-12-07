import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

const expertiseLevels = ["HIGH", "MODERATE", "WORKING_KNOWLEDGE"] as const;

const MAX_CV_BYTES = 20 * 1024 * 1024;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;

export class ReviewerApplicationJelCodeDto {
  @IsUUID()
  jelCodeId!: string;

  @IsIn(expertiseLevels)
  expertiseLevel!: (typeof expertiseLevels)[number];
}

export class CreateReviewerApplicationDto {
  @IsUUID()
  journalId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class UpdateReviewerApplicationDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  institution?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  academicTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  highestAcademicDegree?: string;

  @IsOptional()
  @IsUrl({
    require_protocol: true,
    protocols: ["http", "https"],
  })
  @MaxLength(500)
  institutionalProfileUrl?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  institutionalEmail?: string;

  @IsOptional()
  @IsString()
  @Matches(/^0000-\d{4}-\d{4}-\d{3}[\dX]$/i, {
    message: "ORCID must use the format 0000-0000-0000-0000",
  })
  orcid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  scopusAuthorId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  wosResearcherId?: string;

  @IsOptional()
  @IsUrl({
    require_protocol: true,
    protocols: ["http", "https"],
  })
  @MaxLength(500)
  googleScholarUrl?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  researchInterests?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  yearsResearchExperience?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  peerReviewedPublications?: number;

  @IsOptional()
  @IsBoolean()
  previousReviewExperience?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  journalsReviewed?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  biography?: string;

  @IsOptional()
  @IsBoolean()
  conflictOfInterestAccepted?: boolean;

  @IsOptional()
  @IsBoolean()
  confidentialityAccepted?: boolean;

  @IsOptional()
  @IsBoolean()
  responsibleAiAccepted?: boolean;

  @IsOptional()
  @IsBoolean()
  informationAccuracyConfirmed?: boolean;
}

export class ReviewerApplicationPublicationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(300)
  journal!: string;

  @IsInt()
  @Min(1900)
  @Max(2100)
  year!: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  doi?: string;

  @IsOptional()
  @IsUrl({
    require_protocol: true,
    protocols: ["http", "https"],
  })
  @MaxLength(500)
  url?: string;
}

export class UpdateReviewerApplicationPublicationsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewerApplicationPublicationDto)
  representativePublications!: ReviewerApplicationPublicationDto[];
}

export class UpdateReviewerApplicationJelCodesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewerApplicationJelCodeDto)
  jelCodes!: ReviewerApplicationJelCodeDto[];
}

export class InitiateReviewerCvUploadDto {
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  filename!: string;

  @IsString()
  mimeType!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_CV_BYTES)
  sizeBytes!: number;

  @IsString()
  @Matches(SHA256_PATTERN)
  checksum!: string;
}

export class FinalizeReviewerCvUploadDto {
  @IsString()
  @Matches(SHA256_PATTERN)
  checksum!: string;
}

export class ReviewerApplicationVerificationDto {
  @IsBoolean()
  identityVerified!: boolean;

  @IsBoolean()
  affiliationVerified!: boolean;

  @IsBoolean()
  scholarlyProfileVerified!: boolean;

  @IsBoolean()
  publicationsVerified!: boolean;

  @IsBoolean()
  expertiseVerified!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  verificationNote?: string;
}

export class ReviewerApplicationDecisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  note?: string;
}

export class ReviewerApplicationRequiredDecisionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  note!: string;
}

export class ReviewerApplicationListDto {
  @IsOptional()
  @IsIn([
    "DRAFT",
    "SUBMITTED",
    "UNDER_REVIEW",
    "MORE_INFORMATION_REQUIRED",
    "APPROVED",
    "REJECTED",
    "WITHDRAWN",
  ])
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;
}

export class BindLegacyReviewerJournalDto {
  @IsUUID()
  journalId!: string;
}
