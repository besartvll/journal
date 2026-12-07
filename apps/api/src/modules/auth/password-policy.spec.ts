import { validate } from "class-validator";
import { satisfiesPasswordPolicy } from "@jms/shared";
import { ChangePasswordDto, RegisterDto, ResetPasswordDto } from "./dto";

describe("Password policy consistency", () => {
  it.each([
    "short",
    "abcdefghijkl",
    "Abcdefghijk1",
    "Abcdefghij1!",
    "Abcdefghij1£",
    "Abcdefghij1 ",
    "Abcdefghij1é",
    "Abcdefghij1🙂",
  ])(
    "aligns frontend validation and all password DTOs for %s",
    async (password) => {
      for (const [Dto, field] of [
        [RegisterDto, "password"],
        [ResetPasswordDto, "password"],
        [ChangePasswordDto, "newPassword"],
      ] as const) {
        const dto = Object.assign(new Dto(), { [field]: password });
        const errors = await validate(dto);
        expect(!errors.some((error) => error.property === field)).toBe(
          satisfiesPasswordPolicy(password),
        );
      }
    },
  );
});
