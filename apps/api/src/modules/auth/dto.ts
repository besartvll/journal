import {
  Equals,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsStrongPassword,
  MinLength,
} from "class-validator";
import { PASSWORD_POLICY, ROLE_KEYS } from "@jms/shared";
export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsStrongPassword(PASSWORD_POLICY)
  password!: string;

  @IsString()
  firstName!: string;

  @IsString()
  lastName!: string;

  @IsOptional()
  @IsString()
  institution?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @Equals(true, {
    message: "You must accept the Terms of Use.",
  })
  acceptTerms!: boolean;

  @Equals(true, {
    message: "You must acknowledge the Privacy Policy.",
  })
  acceptPrivacy!: boolean;
}

export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class RefreshDto {
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class SwitchWorkspaceDto {
  @IsOptional()
  @IsString()
  journalId?: string | null;

  @IsString()
  @IsIn(Object.values(ROLE_KEYS))
  roleKey!: string;
}

export class ForgotPasswordDto {
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @IsString()
  token!: string;

  @IsStrongPassword(PASSWORD_POLICY)
  password!: string;
}

export class VerifyEmailDto {
  @IsString()
  @MinLength(1)
  token!: string;
}

export class ResendVerificationDto {
  @IsEmail()
  email!: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword!: string;

  @IsStrongPassword(PASSWORD_POLICY)
  newPassword!: string;
}
