import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { FileVisibility, Prisma } from "@prisma/client";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

@ApiBearerAuth()
@ApiTags("files")
@Controller("files")
export class FilesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get("manuscript/:manuscriptId")
  @Permissions(
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.productionView,
  )
  async list(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    await this.assertManuscriptAccess(manuscriptId, user);
    return this.prisma.manuscriptFile.findMany({
      where: {
        manuscriptId,
        active: true,
        visibility: { in: this.allowedVisibilities(user) },
      },
      orderBy: { uploadedAt: "desc" },
    });
  }

  @Get(":id/signed-url")
  @Permissions(
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.productionView,
  )
  async signedUrl(
    @Param("id") id: string,
    @CurrentUser() user: RequestUser,
    @Query("downloadName") downloadName?: string,
  ) {
    const file = await this.prisma.manuscriptFile.findFirst({
      where: {
        id,
        active: true,
        visibility: { in: this.allowedVisibilities(user) },
      },
    });
    if (!file) throw new NotFoundException("File not found");
    await this.assertManuscriptAccess(file.manuscriptId, user);

    const client = new S3Client({
      region: process.env.S3_REGION,
      endpoint: process.env.S3_ENDPOINT,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY ?? "",
        secretAccessKey: process.env.S3_SECRET_KEY ?? "",
      },
    });
    const filename = sanitizeDownloadName(
      downloadName ?? file.originalFilename,
    );
    const command = new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: file.storagePath,
      ResponseContentDisposition: `attachment; filename="${filename}"`,
    });
    return { url: await getSignedUrl(client, command, { expiresIn: 300 }) };
  }

  private async assertManuscriptAccess(
    manuscriptId: string,
    user: RequestUser,
  ) {
    const access: Prisma.ManuscriptWhereInput[] = [];
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadAll)) {
      access.push(
        user.roleKeys.includes(ROLE_KEYS.systemAdministrator) ||
          !user.journalIds.length
          ? {}
          : { journalId: { in: user.journalIds } },
      );
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadOwn)) {
      access.push(
        { createdById: user.sub },
        { authors: { some: { author: { userId: user.sub } } } },
      );
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadAssigned)) {
      access.push(
        { editorAssignments: { some: { editorId: user.sub, active: true } } },
        {
          reviewerAssignments: {
            some: { reviewer: { userId: user.sub }, active: true },
          },
        },
      );
    }
    if (user.permissions.includes(PERMISSIONS.productionView)) {
      access.push({
        journalId: user.journalIds.length ? { in: user.journalIds } : undefined,
        status: {
          in: [
            "ACCEPTED",
            "IN_COPYEDITING",
            "PROOFS_SENT",
            "PROOF_CORRECTIONS_RECEIVED",
            "READY_FOR_PUBLICATION",
            "PUBLISHED",
          ],
        },
      });
    }
    const manuscript = await this.prisma.manuscript.findFirst({
      where: {
        id: manuscriptId,
        deletedAt: null,
        OR: access.length
          ? access
          : [{ id: "00000000-0000-0000-0000-000000000000" }],
      },
      select: { id: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
  }

  private allowedVisibilities(user: RequestUser): FileVisibility[] {
    if (user.activeRoleKey === ROLE_KEYS.reviewer) {
      return ["REVIEWER_VISIBLE", "PUBLIC"];
    }
    if (user.activeRoleKey === ROLE_KEYS.author) {
      return ["AUTHOR_VISIBLE", "PUBLIC"];
    }
    if (user.activeRoleKey === ROLE_KEYS.productionEditor) {
      return ["PRODUCTION_ONLY", "PUBLIC"];
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadAll)) {
      return [
        "AUTHOR_VISIBLE",
        "REVIEWER_VISIBLE",
        "EDITOR_ONLY",
        "PRODUCTION_ONLY",
        "PUBLIC",
      ];
    }
    if (user.permissions.includes(PERMISSIONS.productionView)) {
      return ["PRODUCTION_ONLY", "PUBLIC"];
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadOwn)) {
      return ["AUTHOR_VISIBLE", "PUBLIC"];
    }
    return ["AUTHOR_VISIBLE", "REVIEWER_VISIBLE", "EDITOR_ONLY", "PUBLIC"];
  }
}

function sanitizeDownloadName(filename: string) {
  const safe = filename
    .replace(/[\r\n"]/g, "")
    .replace(/[<>:/\\|?*]/g, "-")
    .trim();
  return (safe || "download").slice(0, 180);
}
