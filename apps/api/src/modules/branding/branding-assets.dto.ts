import { IsIn, IsInt, IsString, Matches, Max, Min } from "class-validator";

export const BRANDING_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const BRANDING_ASSET_KINDS = [
  "LOGO",
  "DARK_LOGO",
  "SYMBOL",
  "FAVICON",
] as const;

export const BRANDING_ALLOWED_MIME_TYPES = [
  "image/png",
  "image/webp",
] as const;

export class InitiateBrandingAssetUploadDto {
  @IsString()
  filename!: string;

  @IsString()
  @IsIn(BRANDING_ASSET_KINDS)
  kind!: (typeof BRANDING_ASSET_KINDS)[number];

  @IsString()
  @IsIn(BRANDING_ALLOWED_MIME_TYPES)
  mimeType!: (typeof BRANDING_ALLOWED_MIME_TYPES)[number];

  @IsInt()
  @Min(1)
  @Max(BRANDING_MAX_UPLOAD_BYTES)
  sizeBytes!: number;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/i)
  checksum!: string;
}

export class FinalizeBrandingAssetUploadDto {
  @IsString()
  @Matches(/^[a-f0-9]{64}$/i)
  checksum!: string;
}
