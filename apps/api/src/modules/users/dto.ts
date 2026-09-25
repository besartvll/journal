import {
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from "class-validator";

function OptionalUrl() {
  return ValidateIf(
    (_object: unknown, value: unknown) =>
      value !== undefined && value !== null && value !== "",
  );
}

export class UpdateMyProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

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
  @MaxLength(100)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  biography?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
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
  @OptionalUrl()
  @IsUrl({ require_protocol: true })
  @MaxLength(1000)
  googleScholarUrl?: string;

  @IsOptional()
  @OptionalUrl()
  @IsUrl({ require_protocol: true })
  @MaxLength(1000)
  researchGateUrl?: string;

  @IsOptional()
  @OptionalUrl()
  @IsUrl({ require_protocol: true })
  @MaxLength(1000)
  institutionalProfileUrl?: string;

  @IsOptional()
  @OptionalUrl()
  @IsUrl({ require_protocol: true })
  @MaxLength(1000)
  semanticScholarUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  openAlexAuthorId?: string;

  @IsOptional()
  @OptionalUrl()
  @IsUrl({ require_protocol: true })
  @MaxLength(1000)
  ssrnProfileUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  repecAuthorId?: string;
}
