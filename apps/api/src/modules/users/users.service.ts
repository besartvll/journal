import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { normalizeOrcid } from "@jms/shared";
import { PaginationDto } from "../../common/pagination.dto";
import { PrismaService } from "../../prisma/prisma.service";
import { UpdateMyProfileDto } from "./dto";

const PROFILE_SELECT = {
  id: true,
  email: true,
  emailVerifiedAt: true,

  firstName: true,
  lastName: true,
  fullName: true,

  institution: true,
  department: true,
  academicTitle: true,
  country: true,
  phone: true,
  biography: true,

  orcid: true,
  orcidVerifiedAt: true,

  scopusAuthorId: true,
  wosResearcherId: true,
  googleScholarUrl: true,
  researchGateUrl: true,
  institutionalProfileUrl: true,
  semanticScholarUrl: true,
  openAlexAuthorId: true,
  ssrnProfileUrl: true,
  repecAuthorId: true,

  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async profile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PROFILE_SELECT,
    });

    if (!user) {
      throw new NotFoundException("User profile was not found.");
    }

    return {
      ...user,
      emailVerified: Boolean(user.emailVerifiedAt),
      orcidVerified: Boolean(user.orcidVerifiedAt),
    };
  }

  async updateProfile(userId: string, dto: UpdateMyProfileDto) {
    const current = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        orcid: true,
      },
    });

    if (!current) {
      throw new NotFoundException("User profile was not found.");
    }

    const firstName =
      dto.firstName !== undefined
        ? requiredText(dto.firstName, "First name")
        : current.firstName;

    const lastName =
      dto.lastName !== undefined
        ? requiredText(dto.lastName, "Last name")
        : current.lastName;

    const fullName = `${firstName} ${lastName}`.trim();

    const normalizedOrcid =
      dto.orcid !== undefined
        ? normalizeOptionalOrcid(dto.orcid)
        : undefined;

    const orcidChanged =
      dto.orcid !== undefined &&
      normalizedOrcid !== (current.orcid ?? null);

    const userData = {
      ...(dto.firstName !== undefined ? { firstName } : {}),
      ...(dto.lastName !== undefined ? { lastName } : {}),
      ...(dto.firstName !== undefined || dto.lastName !== undefined
        ? { fullName }
        : {}),

      ...(dto.institution !== undefined
        ? { institution: optionalText(dto.institution) }
        : {}),
      ...(dto.department !== undefined
        ? { department: optionalText(dto.department) }
        : {}),
      ...(dto.academicTitle !== undefined
        ? { academicTitle: optionalText(dto.academicTitle) }
        : {}),
      ...(dto.country !== undefined
        ? { country: optionalText(dto.country) }
        : {}),
      ...(dto.phone !== undefined
        ? { phone: optionalText(dto.phone) }
        : {}),
      ...(dto.biography !== undefined
        ? { biography: optionalText(dto.biography) }
        : {}),

      ...(dto.orcid !== undefined
        ? {
            orcid: normalizedOrcid,
            ...(orcidChanged ? { orcidVerifiedAt: null } : {}),
          }
        : {}),

      ...(dto.scopusAuthorId !== undefined
        ? { scopusAuthorId: optionalText(dto.scopusAuthorId) }
        : {}),
      ...(dto.wosResearcherId !== undefined
        ? { wosResearcherId: optionalText(dto.wosResearcherId) }
        : {}),
      ...(dto.googleScholarUrl !== undefined
        ? { googleScholarUrl: optionalText(dto.googleScholarUrl) }
        : {}),
      ...(dto.researchGateUrl !== undefined
        ? { researchGateUrl: optionalText(dto.researchGateUrl) }
        : {}),
      ...(dto.institutionalProfileUrl !== undefined
        ? {
            institutionalProfileUrl: optionalText(
              dto.institutionalProfileUrl,
            ),
          }
        : {}),
      ...(dto.semanticScholarUrl !== undefined
        ? { semanticScholarUrl: optionalText(dto.semanticScholarUrl) }
        : {}),
      ...(dto.openAlexAuthorId !== undefined
        ? { openAlexAuthorId: optionalText(dto.openAlexAuthorId) }
        : {}),
      ...(dto.ssrnProfileUrl !== undefined
        ? { ssrnProfileUrl: optionalText(dto.ssrnProfileUrl) }
        : {}),
      ...(dto.repecAuthorId !== undefined
        ? { repecAuthorId: optionalText(dto.repecAuthorId) }
        : {}),
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: userData,
      });

      const authorData = {
        ...(dto.firstName !== undefined ? { firstName } : {}),
        ...(dto.lastName !== undefined ? { lastName } : {}),
        ...(dto.firstName !== undefined || dto.lastName !== undefined
          ? { fullName }
          : {}),

        ...(dto.institution !== undefined
          ? { institution: optionalText(dto.institution) }
          : {}),
        ...(dto.academicTitle !== undefined
          ? { academicTitle: optionalText(dto.academicTitle) }
          : {}),
        ...(dto.country !== undefined
          ? { country: optionalText(dto.country) }
          : {}),
        ...(dto.orcid !== undefined
          ? { orcid: normalizedOrcid }
          : {}),
      };

      if (Object.keys(authorData).length > 0) {
        await tx.author.updateMany({
          where: {
            userId,
            deletedAt: null,
          },
          data: authorData,
        });
      }
    });

    return this.profile(userId);
  }

  async publications(userId: string) {
    return this.prisma.researchPublication.findMany({
      where: {
        userId,
      },
      orderBy: [
        {
          publicationYear: "desc",
        },
        {
          title: "asc",
        },
      ],
    });
  }

  async syncPublications(userId: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        active: true,
        deletedAt: null,
      },
      select: {
        id: true,
        orcid: true,
        orcidVerifiedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException("User not found.");
    }

    if (!user.orcid) {
      throw new BadRequestException(
        "An ORCID iD is required before publications can be synchronized.",
      );
    }

    const requireVerifiedOrcid = process.env.NODE_ENV === "production";

    if (requireVerifiedOrcid && !user.orcidVerifiedAt) {
      throw new BadRequestException(
        "A verified ORCID iD is required before publications can be synchronized.",
      );
    }

    const apiUrl =
      process.env.CROSSREF_API_URL?.trim() ||
      "https://api.crossref.org/v1";

    const mailto =
      process.env.CROSSREF_MAILTO?.trim() ||
      "editorial-office@ilirias.com";

    const url = new URL(`${apiUrl.replace(/\/$/, "")}/works`);

    url.searchParams.set(
      "filter",
      `orcid:${user.orcid}`,
    );

    url.searchParams.set("rows", "1000");
    url.searchParams.set("mailto", mailto);

    let response: Response;

    try {
      response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent":
            `JEA-Journal-Management-System/0.1 ` +
            `(mailto:${mailto})`,
        },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ServiceUnavailableException(
        "Crossref could not be reached. Please try again later.",
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException(
        `Crossref returned HTTP ${response.status}. Please try again later.`,
      );
    }

    const payload = (await response.json()) as CrossrefResponse;

    const items = Array.isArray(payload.message?.items)
      ? payload.message.items
      : [];

    const synchronizedAt = new Date();

    const normalized = items
      .map((item) => normalizeCrossrefItem(item))
      .filter(
        (
          item,
        ): item is NonNullable<ReturnType<typeof normalizeCrossrefItem>> =>
          Boolean(item),
      );

    const uniqueByDoi = new Map(
      normalized.map((item) => [item.doi, item]),
    );

    const records = [...uniqueByDoi.values()];

    const existing = records.length
      ? await this.prisma.researchPublication.findMany({
          where: {
            userId,
            doi: {
              in: records.map((record) => record.doi),
            },
          },
          select: {
            doi: true,
          },
        })
      : [];

    const existingDois = new Set(
      existing
        .map((record) => record.doi)
        .filter((doi): doi is string => Boolean(doi)),
    );

    if (records.length > 0) {
      await this.prisma.$transaction(
        records.map((record) =>
          this.prisma.researchPublication.upsert({
            where: {
              userId_doi: {
                userId,
                doi: record.doi,
              },
            },
            create: {
              userId,
              title: record.title,
              doi: record.doi,
              journalName: record.journalName,
              publisher: record.publisher,
              publicationYear: record.publicationYear,
              publicationDate: record.publicationDate,
              volume: record.volume,
              issue: record.issue,
              pages: record.pages,

              source: "CROSSREF",
              sourceRecordId: record.doi,

              verifiedByOrcid: Boolean(user.orcidVerifiedAt),
              importedAt: synchronizedAt,
              lastSyncedAt: synchronizedAt,
            },
            update: {
              title: record.title,
              journalName: record.journalName,
              publisher: record.publisher,
              publicationYear: record.publicationYear,
              publicationDate: record.publicationDate,
              volume: record.volume,
              issue: record.issue,
              pages: record.pages,

              source: "CROSSREF",
              sourceRecordId: record.doi,

              verifiedByOrcid: Boolean(user.orcidVerifiedAt),
              lastSyncedAt: synchronizedAt,
            },
          }),
        ),
      );
    }

    const publications = await this.publications(userId);

    return {
      orcid: user.orcid,
      found: items.length,
      synchronized: records.length,
      created: records.filter(
        (record) => !existingDois.has(record.doi),
      ).length,
      updated: records.filter(
        (record) => existingDois.has(record.doi),
      ).length,
      skipped: items.length - records.length,
      lastSyncedAt: synchronizedAt,
      publications,
    };
  }
  async list(query: PaginationDto) {
    const skip = (query.page - 1) * query.pageSize;

    const where = query.search
      ? {
          OR: [
            {
              email: {
                contains: query.search,
                mode: "insensitive" as const,
              },
            },
            {
              fullName: {
                contains: query.search,
                mode: "insensitive" as const,
              },
            },
            {
              institution: {
                contains: query.search,
                mode: "insensitive" as const,
              },
            },
          ],
        }
      : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          fullName: true,
          institution: true,
          country: true,
          active: true,
          emailVerifiedAt: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
          roles: {
            where: {
              active: true,
              role: { active: true },
            },
            select: {
              journalId: true,
              active: true,
              primary: true,
              role: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                  active: true,
                  systemRole: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}

type CrossrefDate = {
  "date-parts"?: number[][];
};

type CrossrefItem = {
  DOI?: string;
  title?: string[];
  "container-title"?: string[];
  publisher?: string;
  published?: CrossrefDate;
  issued?: CrossrefDate;
  volume?: string;
  issue?: string;
  page?: string;
};

type CrossrefResponse = {
  message?: {
    items?: CrossrefItem[];
  };
};

function normalizeCrossrefItem(item: CrossrefItem) {
  const doi = normalizeDoi(item.DOI);

  const title = item.title?.[0]?.trim();

  if (!doi || !title) {
    return null;
  }

  const date =
    crossrefDate(item.published) ??
    crossrefDate(item.issued);

  return {
    doi,
    title,
    journalName:
      item["container-title"]?.[0]?.trim() || null,
    publisher: item.publisher?.trim() || null,
    publicationYear: date?.getUTCFullYear() ?? null,
    publicationDate: date,
    volume: item.volume?.trim() || null,
    issue: item.issue?.trim() || null,
    pages: item.page?.trim() || null,
  };
}

function normalizeDoi(value?: string | null) {
  if (!value?.trim()) {
    return null;
  }

  const normalized = value
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .trim()
    .toLowerCase();

  return normalized || null;
}

function crossrefDate(value?: CrossrefDate) {
  const parts = value?.["date-parts"]?.[0];

  if (!parts?.[0]) {
    return null;
  }

  const year = parts[0];
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;

  const date = new Date(
    Date.UTC(year, month - 1, day),
  );

  return Number.isNaN(date.getTime())
    ? null
    : date;
}
function optionalText(value: string) {
  const normalized = value.trim();
  return normalized || null;
}

function requiredText(value: string, label: string) {
  const normalized = value.trim();

  if (!normalized) {
    throw new BadRequestException(`${label} is required.`);
  }

  return normalized;
}

function normalizeOptionalOrcid(value: string) {
  const normalized = value.trim();

  if (!normalized) {
    return null;
  }

  try {
    return normalizeOrcid(normalized);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "ORCID is invalid.";

    throw new BadRequestException({
      message,
      errors: {
        orcid: [message],
      },
    });
  }
}
