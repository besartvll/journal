import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from "class-validator";

export class AssignHandlingEditorDto {
  @IsUUID()
  handlingEditorId!: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class StartReviewRoundDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  requiredReviewCount = 2;
}

export class ConfirmRoundHandlingEditorDto {
  @IsUUID()
  handlingEditorId!: string;

  @IsOptional()
  @IsString()
  reason?: string;
}
