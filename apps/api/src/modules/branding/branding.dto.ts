import { Type } from "class-transformer";
import {
  IsHexColor,
  IsOptional,
  IsUUID,
  ValidateNested,
} from "class-validator";

export class BrandingColorsDto {
  @IsHexColor()
  primary!: string;

  @IsHexColor()
  secondary!: string;

  @IsHexColor()
  accent!: string;

  @IsHexColor()
  surface!: string;

  @IsHexColor()
  text!: string;
}

export class BrandingAssetsDto {
  @IsOptional()
  @IsUUID()
  logoFileId?: string;

  @IsOptional()
  @IsUUID()
  darkLogoFileId?: string;

  @IsOptional()
  @IsUUID()
  symbolFileId?: string;

  @IsOptional()
  @IsUUID()
  faviconFileId?: string;
}

export class BrandingConfigDto {
  @ValidateNested()
  @Type(() => BrandingColorsDto)
  colors!: BrandingColorsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => BrandingAssetsDto)
  assets?: BrandingAssetsDto;
}
