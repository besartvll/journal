import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
import sharp from "sharp";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 8192;
const MAX_IMAGE_PIXELS = 16_000_000;

export async function verifyBrandingImage(
  buffer: Buffer,
  mimeType: string,
  expectedChecksum: string,
): Promise<void> {
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new BadRequestException("Invalid branding image size");
  }

  const actualChecksum = createHash("sha256")
    .update(buffer)
    .digest("hex");

  if (actualChecksum !== expectedChecksum.toLowerCase()) {
    throw new BadRequestException("Branding asset checksum mismatch");
  }

  const expectedFormat =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
        ? "webp"
        : null;

  if (!expectedFormat) {
    throw new BadRequestException("Unsupported branding image type");
  }

  try {
    const image = sharp(buffer, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      sequentialRead: true,
    });

    const metadata = await image.metadata();

    if (
      metadata.format !== expectedFormat ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > MAX_IMAGE_DIMENSION ||
      metadata.height > MAX_IMAGE_DIMENSION ||
      metadata.width * metadata.height > MAX_IMAGE_PIXELS ||
      (metadata.pages ?? 1) !== 1
    ) {
      throw new BadRequestException(
        "Invalid branding image format or dimensions",
      );
    }

    // Force pixel decoding, rather than relying on image headers alone.
    await image.raw().toBuffer();
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }

    throw new BadRequestException(
      "Branding image could not be decoded or verified",
    );
  }
}
