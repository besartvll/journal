import {
  Body,
  Controller,
  Post,
  Put,
  Get,
  NotFoundException,
  Param,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { IsIn, IsOptional, IsString, IsUUID, IsUrl } from "class-validator";
import { Permissions } from "../../common/permissions.decorator";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { ProductionService } from "./production.service";

class PublicationMetadataDto {
  @IsOptional()
  @IsUUID()
  volumeId?: string;

  @IsOptional()
  @IsUUID()
  issueId?: string;

  @IsOptional()
  @IsString()
  pageRange?: string;

  @IsOptional()
  @IsUrl({
    require_protocol: true,
    protocols: ["http", "https"],
  })
  publicUrl?: string;
}
class AuthorProofResponseDto {
  @IsString()
  @IsIn(["APPROVE", "REQUEST_CORRECTIONS"])
  response!: "APPROVE" | "REQUEST_CORRECTIONS";

  @IsOptional()
  @IsString()
  correctionNotes?: string;
}
@ApiBearerAuth()
@ApiTags("production")
@Controller("production")
export class ProductionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly production: ProductionService,
  ) {}

  @Post("manuscript/:manuscriptId/start")
  @Permissions(PERMISSIONS.productionManage)
  startProduction(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.startProduction(manuscriptId, user);
  }

  @Get("manuscript/:manuscriptId/author-proof")
  @Permissions(PERMISSIONS.manuscriptsReadOwn)
  getAuthorProof(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.getAuthorProof(
      manuscriptId,
      user,
    );
  }
  @Post("manuscript/:manuscriptId/send-proofs")
  @Permissions(PERMISSIONS.productionManage)
  sendProofs(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.sendProofs(
      manuscriptId,
      user,
    );
  }
  @Post("manuscript/:manuscriptId/author-proof-response")
  @Permissions(PERMISSIONS.manuscriptsSubmit)
  authorProofResponse(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: AuthorProofResponseDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.authorProofResponse(
      manuscriptId,
      dto,
      user,
    );
  }
  @Get("manuscript/:manuscriptId/publication-options")
  @Permissions(PERMISSIONS.publicationManage)
  publicationOptions(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.publicationOptions(
      manuscriptId,
      user,
    );
  }

  @Put("manuscript/:manuscriptId/publication-metadata")
  @Permissions(PERMISSIONS.publicationManage)
  updatePublicationMetadata(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: PublicationMetadataDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.updatePublicationMetadata(
      manuscriptId,
      dto,
      user,
    );
  }
  @Post("manuscript/:manuscriptId/mark-ready-for-publication")
  @Permissions(PERMISSIONS.productionManage)
  markReadyForPublication(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.markReadyForPublication(
      manuscriptId,
      user,
    );
  }
  @Post("manuscript/:manuscriptId/publish")
  @Permissions(PERMISSIONS.publicationManage)
  publishManuscript(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.publishManuscript(
      manuscriptId,
      user,
    );
  }
  @Post("manuscript/:manuscriptId/generate-working-document")
  @Permissions(PERMISSIONS.productionManage)
  generateWorkingDocument(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.production.generateWorkingDocument(
      manuscriptId,
      user,
    );
  }

  @Get()
  @Permissions(PERMISSIONS.productionView)
  list(@CurrentUser() user: RequestUser) {
    return this.prisma.productionRecord.findMany({
      where: user.roleKeys.includes("SYSTEM_ADMINISTRATOR")
        ? {}
        : {
            manuscript: {
              journalId: user.journalIds.length
                ? { in: user.journalIds }
                : undefined,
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
            },
          },
      include: { manuscript: true },
      orderBy: { updatedAt: "desc" },
    });
  }
}
