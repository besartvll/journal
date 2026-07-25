import { IsBoolean, IsIn, IsOptional, IsString, IsUUID } from "class-validator";

export class InviteReviewerDto {
  @IsUUID()
  manuscriptId!: string;

  @IsUUID()
  versionId!: string;

  @IsUUID()
  reviewerId!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ReviewerResponseDto {
  @IsString()
  @IsIn(["ACCEPTED", "DECLINED"])
  response!: "ACCEPTED" | "DECLINED";

  @IsOptional()
  @IsString()
  conflictOfInterestDeclaration?: string;

  @IsOptional()
  @IsString()
  declineReason?: string;

  @IsBoolean()
  confidentialityAgreementAccepted!: boolean;
}
