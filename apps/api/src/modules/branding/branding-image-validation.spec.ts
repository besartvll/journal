import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { verifyBrandingImage } from "./branding-image-validation";

function checksum(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

async function createImage(
  format: "png" | "webp",
  width = 64,
  height = 64,
): Promise<Buffer> {
  const image = sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 4, g: 43, b: 74, alpha: 1 },
    },
  });

  return format === "png"
    ? image.png().toBuffer()
    : image.webp().toBuffer();
}

describe("verifyBrandingImage", () => {
  it("accepts a valid PNG image", async () => {
    const buffer = await createImage("png");

    await expect(
      verifyBrandingImage(buffer, "image/png", checksum(buffer)),
    ).resolves.toBeUndefined();
  });

  it("accepts a valid WebP image", async () => {
    const buffer = await createImage("webp");

    await expect(
      verifyBrandingImage(buffer, "image/webp", checksum(buffer)),
    ).resolves.toBeUndefined();
  });

  it("rejects an incorrect SHA-256 checksum", async () => {
    const buffer = await createImage("png");

    await expect(
      verifyBrandingImage(buffer, "image/png", "0".repeat(64)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects a mismatch between MIME type and image format", async () => {
    const buffer = await createImage("png");

    await expect(
      verifyBrandingImage(buffer, "image/webp", checksum(buffer)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects a non-image file", async () => {
    const buffer = Buffer.from("This is not an image");

    await expect(
      verifyBrandingImage(buffer, "image/png", checksum(buffer)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects a truncated PNG image", async () => {
    const valid = await createImage("png");
    const truncated = valid.subarray(0, 30);

    await expect(
      verifyBrandingImage(truncated, "image/png", checksum(truncated)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects an unsupported MIME type", async () => {
    const buffer = await createImage("png");

    await expect(
      verifyBrandingImage(buffer, "image/jpeg", checksum(buffer)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects a file larger than 5 MB", async () => {
    const buffer = Buffer.alloc(5 * 1024 * 1024 + 1);

    await expect(
      verifyBrandingImage(buffer, "image/png", checksum(buffer)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects images exceeding the dimension limit", async () => {
    const buffer = await createImage("png", 8193, 1);

    await expect(
      verifyBrandingImage(buffer, "image/png", checksum(buffer)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects images exceeding the pixel limit", async () => {
    const buffer = await createImage("png", 5000, 4000);

    await expect(
      verifyBrandingImage(buffer, "image/png", checksum(buffer)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
