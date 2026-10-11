import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from "class-validator";
import { PartialType } from "@nestjs/swagger";

export class JournalDetailsDto {
  @IsString()
  name!: string;

  @IsString()
  shortName!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      "DOI code must contain lowercase letters, numbers, or single hyphens only.",
  })
  doiCode?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{3}[\dXx]$/, {
    message: "ISSN must use the format 0000-0000.",
  })
  issn?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{3}[\dXx]$/, {
    message: "eISSN must use the format 0000-0000.",
  })
  eIssn?: string;

  @IsOptional()
  @IsString()
  publisher?: string;

  @IsOptional()
  @IsString()
  website?: string;

  @IsEmail()
  contactEmail!: string;

  @IsOptional()
  @IsString()
  editorialOfficeAddress?: string;

  @IsOptional()
  @IsString()
  defaultLanguage?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  supportedLanguages?: string[];

  @IsOptional()
  @IsIn(["SINGLE_BLIND", "DOUBLE_BLIND", "OPEN_REVIEW"])
  reviewModel?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  defaultInvitationResponseDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(180)
  defaultReviewDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(180)
  defaultRevisionDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  reviewReminderDaysBeforeDue?: number;

  @IsOptional()
  @IsString()
  manuscriptIdFormat?: string;

  @IsOptional()
  @IsString()
  versionIdFormat?: string;

  @IsOptional()
  @IsString()
  timeZone?: string;

  @IsOptional()
  @IsBoolean()
  doiEnabled?: boolean;

  @IsOptional()
  @IsString()
  doiPrefix?: string;

  @IsOptional()
  @IsString()
  doiSuffixPattern?: string;

  @IsOptional()
  @IsString()
  crossrefDepositorName?: string;

  @IsOptional()
  @IsEmail()
  crossrefDepositorEmail?: string;

  @IsOptional()
  @IsBoolean()
  crossrefDepositEnabled?: boolean;
}

export class CreateJournalDto extends JournalDetailsDto {}

export class UpdateJournalDto extends PartialType(JournalDetailsDto) {}

export class AssignJournalStaffDto {
  @IsUUID()
  userId!: string;
}

export class AssignManagingEditorDto extends AssignJournalStaffDto {}
export class CreateVolumeDto {
  @IsString()
  number!: string;

  @IsInt()
  @Min(1900)
  @Max(2200)
  year!: number;
}

export class UpdateVolumeDto extends PartialType(CreateVolumeDto) {}

export class CreateIssueDto {
  @IsString()
  number!: string;

  @IsOptional()
  @IsString()
  title?: string;
}

export class UpdateIssueDto extends PartialType(CreateIssueDto) {}

export class ScheduleIssuePublicationDto {
  @IsDateString()
  scheduledAt!: string;
}
