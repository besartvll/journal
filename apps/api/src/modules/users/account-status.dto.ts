import {
  IsBoolean,
  IsEmail,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

export class UpdateAccountStatusDto {
  @IsBoolean()
  active!: boolean;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}

export class ManuallyVerifyEmailDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsBoolean()
  ownershipConfirmedAfterResend!: boolean;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;
}
