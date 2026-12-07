import { IsBoolean, IsString, MaxLength, MinLength } from "class-validator";

export class UpdateAccountStatusDto {
  @IsBoolean()
  active!: boolean;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}
