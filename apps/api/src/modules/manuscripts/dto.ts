import { Type } from "class-transformer";
import {
  ArrayMinSize,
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
