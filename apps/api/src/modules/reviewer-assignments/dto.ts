import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from "class-validator";

export class InviteReviewerDto {
  @IsUUID()
  manuscriptId!: string;

  @IsUUID()
  versionId!: string;

  @IsOptional()
  @IsUUID()
  reviewRoundId?: string;

  @IsUUID()
  reviewerId!: string;

  @IsOptional()
  @IsDateString()
  invitationResponseDueAt?: string;

  @IsOptional()
  @IsDateString()
  reviewDueAt?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class InviteReviewersDto {
  @IsUUID()
  manuscriptId!: string;

  @IsUUID()
  versionId!: string;

  @IsOptional()
  @IsUUID()
  reviewRoundId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsUUID("4", { each: true })
  reviewerIds!: string[];

  @IsOptional()
  @IsDateString()
  invitationResponseDueAt?: string;

  @IsOptional()
  @IsDateString()
  reviewDueAt?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReplaceReviewerDto {
  @IsUUID()
  reviewerId!: string;

  @IsString()
  reason!: string;

  @IsOptional()
  @IsDateString()
  invitationResponseDueAt?: string;

  @IsOptional()
  @IsDateString()
  reviewDueAt?: string;
}

export class ReviewerResponseDto {
  @IsString()
  @IsIn(["ACCEPTED", "DECLINED"])
  response!: "ACCEPTED" | "DECLINED";

  @IsString()
  conflictOfInterestDeclaration!: string;

  @IsOptional()
  @IsString()
  declineReason?: string;

  @IsBoolean()
  confidentialityAgreementAccepted!: boolean;
}
