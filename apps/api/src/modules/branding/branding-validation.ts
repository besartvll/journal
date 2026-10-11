import { BadRequestException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import type { Prisma } from "@jms/database";
import { BrandingConfigDto } from "./branding.dto";

export async function validateStoredBrandingConfig(
  value: Prisma.JsonValue,
): Promise<BrandingConfigDto> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BadRequestException("Invalid branding draft");
  }

  const config = plainToInstance(BrandingConfigDto, value);

  const errors = await validate(config, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  });

  if (errors.length > 0) {
    throw new BadRequestException(
      "Branding draft contains invalid configuration",
    );
  }

  return config;
}
