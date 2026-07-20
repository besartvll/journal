import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

@ApiBearerAuth()
@ApiTags("files")
@Controller("files")
export class FilesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("manuscript/:manuscriptId")
  @Permissions(PERMISSIONS.manuscriptsReadOwn, PERMISSIONS.manuscriptsReadAll)
  list(@Param("manuscriptId") manuscriptId: string) {
    return this.prisma.manuscriptFile.findMany({
      where: { manuscriptId, active: true },
      orderBy: { uploadedAt: "desc" },
    });
  }

  @Get(":id/signed-url")
  @Permissions(
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.reviewsSubmit,
  )
  async signedUrl(
    @Param("id") id: string,
    @Query("downloadName") downloadName?: string,
  ) {
    const file = await this.prisma.manuscriptFile.findUniqueOrThrow({
      where: { id },
    });
    const client = new S3Client({
      region: process.env.S3_REGION,
      endpoint: process.env.S3_ENDPOINT,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY ?? "",
        secretAccessKey: process.env.S3_SECRET_KEY ?? "",
      },
    });
    const command = new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: file.storagePath,
      ResponseContentDisposition: `attachment; filename="${downloadName ?? file.originalFilename}"`,
    });
    return { url: await getSignedUrl(client, command, { expiresIn: 300 }) };
  }
}
