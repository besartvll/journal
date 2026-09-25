import {
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from "class-validator";

const FINAL_DECISION_TYPES = [
  "REJECT",
  "MAJOR_REVISION",
  "MINOR_REVISION",
  "ACCEPT",
] as const;

export class CreateDecisionDto {
  @IsUUID()
  manuscriptId!: string;

  @IsUUID()
  versionId!: string;

  @IsString()
  @IsIn(FINAL_DECISION_TYPES)
  decisionType!:
    | "REJECT"
    | "MAJOR_REVISION"
    | "MINOR_REVISION"
    | "ACCEPT";

  @IsString()
  decisionLetter!: string;

  @IsArray()
  includedReviewerComments: string[] = [];

  @IsOptional()
  @IsDateString()
  revisionDueAt?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
export class PreviewDecisionLetterDto {
  @IsUUID()
  manuscriptId!: string;

  @IsString()
  @IsIn(FINAL_DECISION_TYPES)
  decisionType!:
    | "REJECT"
    | "MAJOR_REVISION"
    | "MINOR_REVISION"
    | "ACCEPT";
}