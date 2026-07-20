import {
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
} from "class-validator";

export class CreateDecisionDto {
  @IsUUID()
  manuscriptId!: string;

  @IsUUID()
  versionId!: string;

  @IsString()
  decisionType!:
    | "DESK_REJECT"
    | "REJECT"
    | "MAJOR_REVISION"
    | "MINOR_REVISION"
    | "ACCEPT"
    | "WITHDRAWN"
    | "ADMINISTRATIVE_CLOSURE";

  @IsOptional()
  @IsString()
  handlingEditorRecommendation?: string;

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
