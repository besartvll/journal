import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsIn,
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateNested,
  IsInt,
  Min,
  ValidateIf,
} from "class-validator";

export class ManuscriptAuthorDto {
  @IsOptional()
  @IsUUID()
  authorId?: string;

  @IsString()
  firstName!: string;

  @IsString()
  lastName!: string;

  @IsEmail()
  email!: string;

  @IsString()
  institution!: string;

  @IsString()
  country!: string;

  @IsOptional()
  @IsString()
  orcid?: string;

  @IsInt()
  @Min(1)
  authorOrder!: number;

  @IsString()
  role!: "Corresponding Author" | "Co-author";

  @IsBoolean()
  isCorresponding!: boolean;

  @IsOptional()
  @IsString()
  contributionStatement?: string;
}

export class SubmitManuscriptDto {
  @IsUUID()
  journalId!: string;

  @IsUUID()
  articleTypeId!: string;

  @IsString()
  @MinLength(10)
  title!: string;

  @IsOptional()
  @IsString()
  shortTitle?: string;

  @IsString()
  @MinLength(100)
  abstract!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  keywords!: string[];

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(5)
  @ArrayUnique((code: string) => code.trim().toUpperCase())
  @IsString({ each: true })
  jelCodes: string[] = [];

  @IsString()
  language = "en";

  @IsOptional()
  @IsString()
  coverLetter?: string;

  @IsString()
  ethicalDeclarations!: string;

  @IsOptional()
  @IsString()
  fundingInformation?: string;

  @IsString()
  conflictOfInterest!: string;

  @IsString()
  dataAvailability!: string;

  @ValidateNested({ each: true })
  @Type(() => ManuscriptAuthorDto)
  @ArrayMinSize(1)
  authors!: ManuscriptAuthorDto[];
}

export class DraftManuscriptFileDto {
  @IsString()
  originalFilename!: string;

  @IsString()
  mimeType!: string;

  @IsInt()
  @Min(1)
  sizeBytes!: number;

  @IsOptional()
  @IsString()
  checksum?: string;

  @IsString()
  @IsIn([
    "ORIGINAL_MANUSCRIPT",
    "REVISED_MANUSCRIPT",
    "ANONYMOUS_MANUSCRIPT",
    "TITLE_PAGE",
    "COVER_LETTER",
    "SUPPLEMENTARY_MATERIAL",
    "ANONYMOUS_SUPPLEMENTARY",
    "IDENTIFYING_SUPPLEMENTARY",
    "OTHER_EDITORIAL_FILE",
  ])
  category!: string;
}

export class CreateDraftManuscriptDto {
  @IsUUID()
  journalId!: string;

  @IsUUID()
  articleTypeId!: string;

  @IsString()
  @MinLength(3)
  title!: string;

  @IsOptional()
  @IsString()
  shortTitle?: string;

  @IsOptional()
  @IsString()
  abstract?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  jelCodes?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  jelClassifications?: string[];
}

export class UpdateManuscriptDto {
  @IsOptional()
  @IsUUID()
  articleTypeId?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  title?: string;

  @IsOptional()
  @IsString()
  shortTitle?: string;

  @IsOptional()
  @IsString()
  abstract?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  jelCodes?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  jelClassifications?: string[];

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => ManuscriptAuthorDto)
  authors?: ManuscriptAuthorDto[];

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => DraftManuscriptFileDto)
  files?: DraftManuscriptFileDto[];

  @IsOptional()
  @IsString()
  coverLetter?: string;

  @IsOptional()
  @IsString()
  ethicalDeclarations?: string;

  @IsOptional()
  @IsString()
  fundingInformation?: string;

  @ValidateIf((dto) => dto.conflictOfInterest !== undefined)
  @IsString()
  conflictOfInterest?: string;

  @ValidateIf((dto) => dto.dataAvailability !== undefined)
  @IsString()
  dataAvailability?: string;

  @IsOptional()
  @IsBoolean()
  confirmation?: boolean;

  @IsOptional()
  @IsBoolean()
  originalityConfirmed?: boolean;

  @IsOptional()
  @IsBoolean()
  notUnderReviewElsewhere?: boolean;
}

export class StatusChangeDto {
  @IsString()
  newStatus!: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  internalNote?: string;
}
