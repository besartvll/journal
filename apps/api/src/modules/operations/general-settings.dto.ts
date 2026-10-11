import {
  IsEmail,
  IsString,
  MaxLength,
  MinLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from "class-validator";

@ValidatorConstraint({ name: "isValidIanaTimezone", async: false })
class IsValidIanaTimezone implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== "string" || !value.trim()) {
      return false;
    }

    try {
      const resolvedTimezone =
        value === "Europe/Pristina" ? "Europe/Belgrade" : value;

      new Intl.DateTimeFormat("en-US", {
        timeZone: resolvedTimezone,
      });
      return true;
    } catch {
      return false;
    }
  }

  defaultMessage(): string {
    return "timezone must be a valid IANA time zone";
  }
}

export class GeneralSettingsDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  platformName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(150)
  institutionName!: string;

  @IsEmail()
  @MaxLength(254)
  contactEmail!: string;

  @IsString()
  @Validate(IsValidIanaTimezone)
  timezone!: string;
}
