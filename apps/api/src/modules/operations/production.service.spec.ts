import {
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { ROLE_KEYS } from "@jms/shared";
import { ProductionService } from "./production.service";

const productionEditor = {
  sub: "production-editor-1",
  email: "production.editor@example.org",
  sessionId: "session-1",
  permissions: [],
  roleKeys: [ROLE_KEYS.productionEditor],
  activeRoleKey: ROLE_KEYS.productionEditor,
  journalIds: ["journal-1"],
};

function acceptedManuscript() {
  return {
    id: "manuscript-1",
    manuscriptId: "26-JEA-0001",
    journalId: "journal-1",
    status: "ACCEPTED",
    currentVersionId: "version-3",
    submissionDate: new Date("2026-07-01T10:00:00.000Z"),
    publicationDate: null,
    ethicalDeclarations: null,
    fundingInformation: null,
    conflictOfInterest: null,
    dataAvailability: null,
    originalityConfirmed: false,
    notUnderReviewElsewhere: false,
    authors: [
      {
        authorOrder: 1,
        authorRole: "Corresponding Author",
        isCorresponding: true,
        firstNameSnapshot: null,
        lastNameSnapshot: null,
        emailSnapshot: null,
        affiliation: "University of Pristina",
        institutionSnapshot: null,
        countrySnapshot: null,
        orcidSnapshot: null,
        contributionStatement: "Conceptualization and methodology",
        author: {
          firstName: "Arta",
          lastName: "Krasniqi",
          fullName: "Arta Krasniqi",
          email: "author@example.org",
          institution: "University of Pristina",
          country: "Kosovo",
          orcid: "0000-0001-0000-0001",
        },
      },
      {
        authorOrder: 2,
        authorRole: "Co-author",
        isCorresponding: false,
        firstNameSnapshot: "Besnik",
        lastNameSnapshot: "Gashi",
        emailSnapshot: "besnik@example.org",
        affiliation: "University of Tirana",
        institutionSnapshot: "University of Tirana",
        countrySnapshot: "Albania",
        orcidSnapshot: null,
        contributionStatement: null,
        author: {
          firstName: "Different",
          lastName: "Fallback",
          fullName: "Different Fallback",
          email: "fallback@example.org",
          institution: "Fallback Institution",
          country: "Fallback Country",
          orcid: null,
        },
      },
    ],
    keywords: [
      {
        keyword: {
          value: "database-keyword",
        },
      },
    ],
    jelCodes: [
      {
        jelCode: {
          code: "O11",
          label:
            "Macroeconomic Analyses of Economic Development",
        },
      },
      {
        jelCode: {
          code: "F14",
          label: "Empirical Studies of Trade",
        },
      },
    ],
  };
}

function acceptedDecision(options?: {
  versionId?: string;
  includeCleanRevision?: boolean;
  metadataKeywords?: string[];
}) {
  const includeCleanRevision =
    options?.includeCleanRevision ?? true;

  const files = [
    {
      id: "anonymous-file",
      manuscriptId: "manuscript-1",
      versionId: "version-1",
      originalFilename: "anonymous.txt",
      generatedStorageFilename: "anonymous.txt",
      mimeType: "text/plain",
      sizeBytes: BigInt(100),
      checksum: "anonymous-checksum",
      uploadedById: "author-1",
      uploadedAt: new Date("2026-07-01T10:00:00.000Z"),
      category: "ANONYMOUS_MANUSCRIPT",
      visibility: "AUTHOR_VISIBLE",
      storagePath: "anonymous.txt",
      active: true,
      processingStatus: "UPLOADED",
      reviewerApprovedAt: null,
      reviewerApprovedById: null,
      metadataSanitizedAt: null,
      metadataSanitizationNote: null,
      metadata: null,
      deletedAt: null,
    },
    {
      id: "response-file",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename: "Response.docx",
      generatedStorageFilename: "Response.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: BigInt(200),
      checksum: "response-checksum",
      uploadedById: "author-1",
      uploadedAt: new Date("2026-09-03T21:30:00.000Z"),
      category: "AUTHOR_RESPONSE_LETTER",
      visibility: "AUTHOR_VISIBLE",
      storagePath: "response.docx",
      active: true,
      processingStatus: "UPLOADED",
      reviewerApprovedAt: null,
      reviewerApprovedById: null,
      metadataSanitizedAt: null,
      metadataSanitizationNote: null,
      metadata: null,
      deletedAt: null,
    },
  ];

  if (includeCleanRevision) {
    files.push({
      id: "clean-file",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename: "accepted-clean.docx",
      generatedStorageFilename: "accepted-clean.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: BigInt(300),
      checksum: "clean-checksum",
      uploadedById: "author-1",
      uploadedAt: new Date("2026-09-03T21:40:00.000Z"),
      category: "CLEAN_REVISION",
      visibility: "AUTHOR_VISIBLE",
      storagePath: "accepted-clean.docx",
      active: true,
      processingStatus: "UPLOADED",
      reviewerApprovedAt: null,
      reviewerApprovedById: null,
      metadataSanitizedAt: null,
      metadataSanitizationNote: null,
      metadata: null,
      deletedAt: null,
    });
  }

  return {
    id: "decision-1",
    manuscriptId: "manuscript-1",
    versionId: options?.versionId ?? "version-3",
    decisionType: "ACCEPT",
    decisionDate: new Date("2026-09-03T22:11:54.335Z"),
    version: {
      id: options?.versionId ?? "version-3",
      manuscriptId: "manuscript-1",
      versionNumber: 3,
      versionId: "26-JEA-0001-003",
      titleSnapshot:
        "Digital Trade Openness and Small Economy Growth",
      abstractSnapshot:
        "Accepted abstract snapshot for production.",
      status: "REVISION_SUBMITTED",
      submittedAt: new Date("2026-09-03T21:40:39.044Z"),
      submittedById: "author-1",
      lockedAt: new Date("2026-09-03T21:40:39.044Z"),
      metadataSnapshot: {
        seed: true,
        keywords:
          options?.metadataKeywords ?? ["trade", "growth"],
      },
      createdAt: new Date("2026-09-03T21:40:39.044Z"),
      versionFiles: files.map((file) => ({
        id: `link-${file.id}`,
        manuscriptVersionId: "version-3",
        manuscriptFileId: file.id,
        inherited: file.id === "anonymous-file",
        createdAt: new Date(),
        manuscriptFile: file,
      })),
      files: [],
    },
  };
}

function setup(options?: {
  manuscript?: ReturnType<typeof acceptedManuscript> | null;
  decision?: ReturnType<typeof acceptedDecision> | null;
  existingProduction?: object | null;
  reviewRoundCount?: number;
}) {
  const transaction = {
    manuscript: {
      findFirst: jest.fn().mockResolvedValue(
        options && "manuscript" in options
          ? options.manuscript
          : acceptedManuscript(),
      ),
    },
    editorialDecision: {
      findFirst: jest.fn().mockResolvedValue(
        options && "decision" in options
          ? options.decision
          : acceptedDecision(),
      ),
    },
    productionRecord: {
      findUnique: jest.fn().mockResolvedValue(
        options?.existingProduction ?? null,
      ),
      create: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "COPYEDITING",
        acceptedSourceFileId: "clean-file",
        copyeditingStartedAt: new Date(),
      }),
    },
    reviewRound: {
      count: jest.fn().mockResolvedValue(
        options?.reviewRoundCount ?? 3,
      ),
    },
  };

  const prisma = {
    $transaction: jest.fn(
      (callback) => callback(transaction),
    ),
  };

  const transitions = {
    apply: jest.fn().mockResolvedValue({
      manuscript: {
        id: "manuscript-1",
        status: "IN_COPYEDITING",
        currentVersionId: "version-3",
      },
      recordedEmails: [],
    }),
  };

  const events = {
    dispatch: jest.fn().mockResolvedValue(undefined),
  };

  const productionDocuments = {
    buildWorkingDocxBuffer: jest.fn(),
  };

  const storage = {
    putObjectBuffer: jest.fn(),
    deleteObject: jest.fn(),
  };

  const service = new ProductionService(
    prisma as never,
    transitions as never,
    events as never,
    productionDocuments as never,
    storage as never,
  );

  return {
    service,
    transaction,
    transitions,
    events,
  };
}

describe("ProductionService", () => {
  it("starts production from the accepted manuscript and selects CLEAN_REVISION", async () => {
    const {
      service,
      transaction,
      transitions,
      events,
    } = setup();

    const result = await service.startProduction(
      "manuscript-1",
      productionEditor,
    );

    expect(
      transaction.productionRecord.create,
    ).toHaveBeenCalledWith({
      data: expect.objectContaining({
        manuscriptId: "manuscript-1",
        status: "COPYEDITING",
        acceptedSourceFileId: "clean-file",
        copyeditingStartedAt: expect.any(Date),
        productionPackageSnapshot:
          expect.objectContaining({
            manuscript: expect.objectContaining({
              acceptedVersionCode: "26-JEA-0001-003",
              title:
                "Digital Trade Openness and Small Economy Growth",
            }),
            productionSource:
              expect.objectContaining({
                id: "clean-file",
                category: "CLEAN_REVISION",
                originalFilename:
                  "accepted-clean.docx",
              }),
          }),
      }),
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "START_COPYEDITING",
        metadata: expect.objectContaining({
          productionRecordId: "production-1",
          acceptedSourceFileId: "clean-file",
          acceptedVersionId: "version-3",
          acceptedVersionCode: "26-JEA-0001-003",
        }),
      }),
    );

    expect(events.dispatch).toHaveBeenCalledWith([]);

    expect(result).toEqual(
      expect.objectContaining({
        id: "production-1",
        manuscriptId: "manuscript-1",
        productionPackageSnapshot:
          expect.any(Object),
      }),
    );
  });

  it("does not select the response letter or anonymous manuscript as the production source", async () => {
    const { service } = setup();

    const result = await service.startProduction(
      "manuscript-1",
      productionEditor,
    );

    expect(
      result.productionPackageSnapshot.productionSource,
    ).toEqual(
      expect.objectContaining({
        id: "clean-file",
        category: "CLEAN_REVISION",
      }),
    );

    expect(
      result.productionPackageSnapshot.productionSource.id,
    ).not.toBe("response-file");

    expect(
      result.productionPackageSnapshot.productionSource.id,
    ).not.toBe("anonymous-file");
  });

  it("freezes accepted metadata and uses version keywords before manuscript keywords", async () => {
    const { service } = setup();

    const result = await service.startProduction(
      "manuscript-1",
      productionEditor,
    );

    expect(
      result.productionPackageSnapshot.manuscript,
    ).toEqual(
      expect.objectContaining({
        title:
          "Digital Trade Openness and Small Economy Growth",
        abstract:
          "Accepted abstract snapshot for production.",
        keywords: ["trade", "growth"],
        jelClassification: [
          {
            code: "F14",
            label: "Empirical Studies of Trade",
          },
          {
            code: "O11",
            label:
              "Macroeconomic Analyses of Economic Development",
          },
        ],
      }),
    );
  });

  it("falls back to manuscript keyword records when version snapshot has no keywords", async () => {
    const decision = acceptedDecision({
      metadataKeywords: [],
    });

    const { service } = setup({ decision });

    const result = await service.startProduction(
      "manuscript-1",
      productionEditor,
    );

    expect(
      result.productionPackageSnapshot.manuscript
        .keywords,
    ).toEqual(["database-keyword"]);
  });

  it("uses author snapshots when present and Author records as fallback when snapshots are missing", async () => {
    const { service } = setup();

    const result = await service.startProduction(
      "manuscript-1",
      productionEditor,
    );

    expect(
      result.productionPackageSnapshot.authors[0],
    ).toEqual(
      expect.objectContaining({
        authorOrder: 1,
        firstName: "Arta",
        lastName: "Krasniqi",
        fullName: "Arta Krasniqi",
        email: "author@example.org",
        isCorresponding: true,
      }),
    );

    expect(
      result.productionPackageSnapshot.authors[1],
    ).toEqual(
      expect.objectContaining({
        authorOrder: 2,
        firstName: "Besnik",
        lastName: "Gashi",
        fullName: "Besnik Gashi",
        email: "besnik@example.org",
        institution: "University of Tirana",
        country: "Albania",
      }),
    );

    expect(
      result.productionPackageSnapshot
        .correspondingAuthor,
    ).toEqual(
      expect.objectContaining({
        fullName: "Arta Krasniqi",
        email: "author@example.org",
      }),
    );
  });

  it("rejects initialization when production already exists", async () => {
    const { service, transaction, transitions } =
      setup({
        existingProduction: {
          id: "existing-production",
        },
      });

    await expect(
      service.startProduction(
        "manuscript-1",
        productionEditor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      transaction.productionRecord.create,
    ).not.toHaveBeenCalled();

    expect(transitions.apply).not.toHaveBeenCalled();
  });

  it("rejects initialization without an ACCEPT editorial decision", async () => {
    const { service, transaction, transitions } =
      setup({
        decision: null,
      });

    await expect(
      service.startProduction(
        "manuscript-1",
        productionEditor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      transaction.productionRecord.create,
    ).not.toHaveBeenCalled();

    expect(transitions.apply).not.toHaveBeenCalled();
  });

  it("rejects initialization when the accepted decision version differs from the current version", async () => {
    const decision = acceptedDecision({
      versionId: "different-version",
    });

    const { service, transaction, transitions } =
      setup({ decision });

    await expect(
      service.startProduction(
        "manuscript-1",
        productionEditor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      transaction.productionRecord.create,
    ).not.toHaveBeenCalled();

    expect(transitions.apply).not.toHaveBeenCalled();
  });

  it("rejects initialization when no eligible production source file exists", async () => {
    const decision = acceptedDecision({
      includeCleanRevision: false,
    });

    const { service, transaction, transitions } =
      setup({ decision });

    await expect(
      service.startProduction(
        "manuscript-1",
        productionEditor,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(
      transaction.productionRecord.create,
    ).not.toHaveBeenCalled();

    expect(transitions.apply).not.toHaveBeenCalled();
  });

  it("hides a manuscript that is not available as ACCEPTED production work", async () => {
    const { service, transaction } = setup({
      manuscript: null,
    });

    await expect(
      service.startProduction(
        "manuscript-1",
        productionEditor,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(
      transaction.editorialDecision.findFirst,
    ).not.toHaveBeenCalled();
  });

  it("generates and links the Production Working DOCX", async () => {
    const workingBuffer =
      Buffer.from("generated-working-docx");

    const acceptedSource = {
      id: "accepted-source-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename: "accepted-clean.docx",
      generatedStorageFilename:
        "accepted-clean.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: BigInt(300),
      checksum: "accepted-checksum",
      uploadedById: "author-1",
      uploadedAt:
        new Date("2026-09-03T21:40:00.000Z"),
      category: "CLEAN_REVISION",
      visibility: "AUTHOR_VISIBLE",
      storagePath:
        "manuscripts/manuscript-1/version-3/accepted-clean.docx",
      active: true,
      processingStatus: "UPLOADED",
      reviewerApprovedAt: null,
      reviewerApprovedById: null,
      metadataSanitizedAt: null,
      metadataSanitizationNote: null,
      metadata: null,
      deletedAt: null,
    };

    const production = {
      id: "production-1",
      manuscriptId: "manuscript-1",
      status: "COPYEDITING",
      acceptedSourceFileId:
        acceptedSource.id,
      workingFileId: null,
      productionPackageSnapshot: {
        schemaVersion: 1,
        manuscript: {
          title: "Test Article",
          abstract: "Test abstract",
          keywords: ["test"],
          jelClassification: [],
        },
        authors: [],
        timeline: {
          originalSubmissionDate:
            "2026-07-01T10:00:00.000Z",
          reviewRoundCount: 3,
          acceptanceDate:
            "2026-09-04T10:00:00.000Z",
          publicationDate: null,
        },
      },
      manuscript: {
        id: "manuscript-1",
        manuscriptId: "26-JEA-0001",
      },
      acceptedSourceFile:
        acceptedSource,
      workingFile: null,
    };

    const createdFile = {
      id: "working-file-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename:
        "26-JEA-0001-Production-Working.docx",
      generatedStorageFilename:
        "generated-working.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes:
        BigInt(workingBuffer.length),
      checksum: "generated-checksum",
      uploadedById:
        productionEditor.sub,
      category:
        "PRODUCTION_WORKING_MANUSCRIPT",
      visibility:
        "PRODUCTION_ONLY",
      storagePath:
        "generated-storage-path",
      processingStatus:
        "UPLOADED",
      active: true,
      deletedAt: null,
    };

    const transaction = {
      manuscriptFile: {
        create:
          jest.fn().mockResolvedValue(
            createdFile,
          ),
      },
      productionRecord: {
        updateMany:
          jest.fn().mockResolvedValue({
            count: 1,
          }),
      },
    };

    const prisma = {
      productionRecord: {
        findFirst:
          jest.fn().mockResolvedValue(
            production,
          ),
      },
      $transaction:
        jest.fn(
          (callback) =>
            callback(transaction),
        ),
    };

    const productionDocuments = {
      buildWorkingDocxBuffer:
        jest.fn().mockResolvedValue(
          workingBuffer,
        ),
    };

    const storage = {
      putObjectBuffer:
        jest.fn().mockResolvedValue(
          undefined,
        ),
      deleteObject:
        jest.fn().mockResolvedValue(
          undefined,
        ),
    };

    const service =
      new ProductionService(
        prisma as never,
        {} as never,
        {} as never,
        productionDocuments as never,
        storage as never,
      );

    const result =
      await service.generateWorkingDocument(
        "manuscript-1",
        productionEditor,
      );

    expect(
      productionDocuments.buildWorkingDocxBuffer,
    ).toHaveBeenCalledTimes(1);

    expect(
      productionDocuments.buildWorkingDocxBuffer,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        storagePath:
          acceptedSource.storagePath,
        originalFilename:
          acceptedSource.originalFilename,
      }),
      expect.objectContaining({
        editorialHistory: {
          receivedAt:
            "2026-07-01T10:00:00.000Z",
          revisionCount: 3,
          acceptedAt:
            "2026-09-04T10:00:00.000Z",
          publishedAt: null,
        },
      }),
    );

    expect(
      storage.putObjectBuffer,
    ).toHaveBeenCalledTimes(1);

    expect(
      storage.putObjectBuffer.mock.calls[0][0],
    ).toContain(
      "/production/working/",
    );

    expect(
      storage.putObjectBuffer.mock.calls[0][1],
    ).toBe(workingBuffer);

    expect(
      storage.putObjectBuffer.mock.calls[0][2],
    ).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );

    expect(
      transaction.manuscriptFile.create,
    ).toHaveBeenCalledWith({
      data:
        expect.objectContaining({
          manuscriptId:
            "manuscript-1",
          versionId:
            "version-3",
          originalFilename:
            "26-JEA-0001-Production-Working.docx",
          category:
            "PRODUCTION_WORKING_MANUSCRIPT",
          visibility:
            "PRODUCTION_ONLY",
          processingStatus:
            "UPLOADED",
          uploadedById:
            productionEditor.sub,
          sizeBytes:
            BigInt(
              workingBuffer.length,
            ),
        }),
    });

    expect(
      transaction.productionRecord.updateMany,
    ).toHaveBeenCalledWith({
      where:
        expect.objectContaining({
          id: "production-1",
          manuscriptId:
            "manuscript-1",
          status:
            "COPYEDITING",
          workingFileId:
            null,
          acceptedSourceFileId:
            acceptedSource.id,
        }),
      data: {
        workingFileId:
          createdFile.id,
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        productionRecordId:
          "production-1",
        generated: true,
        file:
          expect.objectContaining({
            id: "working-file-1",
            sizeBytes:
              workingBuffer.length,
          }),
      }),
    );

    expect(
      storage.deleteObject,
    ).not.toHaveBeenCalled();
  });

  it("returns the existing Production Working DOCX without regenerating it", async () => {
    const existingFile = {
      id: "working-file-existing",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename:
        "26-JEA-0001-Production-Working.docx",
      generatedStorageFilename:
        "existing-working.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      sizeBytes: BigInt(1234),
      checksum: "existing-checksum",
      uploadedById:
        productionEditor.sub,
      category:
        "PRODUCTION_WORKING_MANUSCRIPT",
      visibility:
        "PRODUCTION_ONLY",
      storagePath:
        "existing-working-path",
      processingStatus:
        "UPLOADED",
      active: true,
      deletedAt: null,
    };

    const prisma = {
      productionRecord: {
        findFirst:
          jest.fn().mockResolvedValue({
            id: "production-1",
            manuscriptId:
              "manuscript-1",
            status:
              "COPYEDITING",
            workingFileId:
              existingFile.id,
            manuscript: {
              id: "manuscript-1",
              manuscriptId:
                "26-JEA-0001",
            },
            acceptedSourceFile:
              null,
            workingFile:
              existingFile,
          }),
      },
      $transaction: jest.fn(),
    };

    const productionDocuments = {
      buildWorkingDocxBuffer:
        jest.fn(),
    };

    const storage = {
      putObjectBuffer:
        jest.fn(),
      deleteObject:
        jest.fn(),
    };

    const service =
      new ProductionService(
        prisma as never,
        {} as never,
        {} as never,
        productionDocuments as never,
        storage as never,
      );

    const result =
      await service.generateWorkingDocument(
        "manuscript-1",
        productionEditor,
      );

    expect(result).toEqual({
      productionRecordId:
        "production-1",
      generated: false,
      file:
        expect.objectContaining({
          id:
            "working-file-existing",
          sizeBytes: 1234,
        }),
    });

    expect(
      productionDocuments.buildWorkingDocxBuffer,
    ).not.toHaveBeenCalled();

    expect(
      storage.putObjectBuffer,
    ).not.toHaveBeenCalled();

    expect(
      prisma.$transaction,
    ).not.toHaveBeenCalled();
  });

  it("deletes the generated storage object when Working DOCX linkage fails", async () => {
    const workingBuffer =
      Buffer.from("working-docx-rollback");

    const acceptedSource = {
      id: "accepted-source-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename:
        "accepted-clean.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      storagePath:
        "accepted-clean.docx",
      active: true,
      processingStatus:
        "UPLOADED",
      deletedAt: null,
    };

    const production = {
      id: "production-1",
      manuscriptId:
        "manuscript-1",
      status: "COPYEDITING",
      acceptedSourceFileId:
        acceptedSource.id,
      workingFileId: null,
      productionPackageSnapshot: {
        schemaVersion: 1,
        manuscript: {
          title: "Test Article",
          abstract:
            "Test abstract",
          keywords: [],
          jelClassification: [],
        },
        authors: [],
        timeline: {},
      },
      manuscript: {
        id: "manuscript-1",
        manuscriptId:
          "26-JEA-0001",
      },
      acceptedSourceFile:
        acceptedSource,
      workingFile: null,
    };

    const transaction = {
      manuscriptFile: {
        create:
          jest.fn().mockResolvedValue({
            id: "orphan-file-1",
            manuscriptId:
              "manuscript-1",
            versionId:
              "version-3",
            sizeBytes:
              BigInt(
                workingBuffer.length,
              ),
          }),
      },
      productionRecord: {
        updateMany:
          jest.fn().mockResolvedValue({
            count: 0,
          }),
      },
    };

    const prisma = {
      productionRecord: {
        findFirst:
          jest.fn().mockResolvedValue(
            production,
          ),
      },
      $transaction:
        jest.fn(
          (callback) =>
            callback(transaction),
        ),
    };

    const productionDocuments = {
      buildWorkingDocxBuffer:
        jest.fn().mockResolvedValue(
          workingBuffer,
        ),
    };

    const storage = {
      putObjectBuffer:
        jest.fn().mockResolvedValue(
          undefined,
        ),
      deleteObject:
        jest.fn().mockResolvedValue(
          undefined,
        ),
    };

    const service =
      new ProductionService(
        prisma as never,
        {} as never,
        {} as never,
        productionDocuments as never,
        storage as never,
      );

    await expect(
      service.generateWorkingDocument(
        "manuscript-1",
        productionEditor,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(
      storage.putObjectBuffer,
    ).toHaveBeenCalledTimes(1);

    expect(
      storage.deleteObject,
    ).toHaveBeenCalledTimes(1);

    expect(
      storage.deleteObject,
    ).toHaveBeenCalledWith(
      storage.putObjectBuffer.mock.calls[0][0],
    );
  });

  it("rejects Working DOCX generation after copyediting has already been completed", async () => {
    const acceptedSource = {
      id: "accepted-source-1",
      manuscriptId: "manuscript-1",
      versionId: "version-3",
      originalFilename:
        "accepted-clean.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      storagePath:
        "accepted-clean.docx",
      active: true,
      processingStatus:
        "UPLOADED",
      deletedAt: null,
    };

    const production = {
      id: "production-1",
      manuscriptId:
        "manuscript-1",
      status: "COPYEDITING",
      acceptedSourceFileId:
        acceptedSource.id,
      workingFileId: null,
      copyeditedFileId:
        "copyedited-file-existing",
      copyeditingCompletedAt:
        new Date("2026-09-03T23:38:20.767Z"),
      productionPackageSnapshot: {
        schemaVersion: 1,
        manuscript: {
          title: "Test Article",
          abstract:
            "Test abstract",
          keywords: [],
          jelClassification: [],
        },
        authors: [],
        timeline: {},
      },
      manuscript: {
        id: "manuscript-1",
        manuscriptId:
          "26-JEA-0001",
      },
      acceptedSourceFile:
        acceptedSource,
      workingFile: null,
    };

    const transaction = {
      manuscriptFile: {
        create:
          jest.fn().mockResolvedValue({
            id: "working-file-created",
            manuscriptId:
              "manuscript-1",
            versionId:
              "version-3",
            sizeBytes: 1000n,
          }),
      },
      productionRecord: {
        updateMany:
          jest.fn().mockResolvedValue({
            count: 1,
          }),
      },
    };

    const prisma = {
      productionRecord: {
        findFirst:
          jest.fn().mockResolvedValue(
            production,
          ),
      },
      $transaction:
        jest.fn(
          (callback) =>
            callback(transaction),
        ),
    };

    const productionDocuments = {
      buildWorkingDocxBuffer:
        jest.fn().mockResolvedValue(
          Buffer.from("working-docx"),
        ),
    };

    const storage = {
      putObjectBuffer:
        jest.fn().mockResolvedValue(
          undefined,
        ),
      deleteObject:
        jest.fn().mockResolvedValue(
          undefined,
        ),
    };

    const service =
      new ProductionService(
        prisma as never,
        {} as never,
        {} as never,
        productionDocuments as never,
        storage as never,
      );

    await expect(
      service.generateWorkingDocument(
        "manuscript-1",
        productionEditor,
      ),
    ).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(
      productionDocuments.buildWorkingDocxBuffer,
    ).not.toHaveBeenCalled();

    expect(
      storage.putObjectBuffer,
    ).not.toHaveBeenCalled();

    expect(
      prisma.$transaction,
    ).not.toHaveBeenCalled();
  });

  it("sends the finalized proof to the author", async () => {
    const proofFile = {
      id: "proof-file-1",
      versionId: "version-3",
      active: true,
      deletedAt: null,
      processingStatus: "UPLOADED",
      category: "PROOF",
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "PROOFS",
        proofFileId: proofFile.id,
        proofFile,
        proofsSentAt: null,
        authorProofStatus: "NOT_SENT",
        manuscript: {
          id: "manuscript-1",
          manuscriptId: "26-JEA-0002",
          title:
            "Digital Trade Integration, Export Performance and Economic Growth in Small Economies",
          status: "IN_COPYEDITING",
          journalId: "journal-1",
          currentVersionId: "version-3",
          journal: {
            name: "Journal of Economy and its Applications",
            shortName: "JEA",
            publisher: "Ilirias Research Institute",
          },
          authors: [
            {
              author: {
                userId: "author-user-1",
                email: "author@example.org",
                fullName: "Arta Krasniqi",
              },
            },
          ],
        },
      }),
      updateMany: jest.fn().mockResolvedValue({
        count: 1,
      }),
    };

    const userRole = {
      findFirst: jest.fn().mockResolvedValue({
        id: "managing-editor-assignment-1",
        journalId: "journal-1",
        active: true,
        primary: true,
        user: {
          fullName: "Fidan Qerimi",
          academicTitle: "Prof. Ass. Dr.",
        },
      }),
    };

    const transaction = {
      productionRecord,
      userRole,
    };

    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: unknown) => unknown) =>
          callback(transaction),
      ),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        recordedEmails: ["email-1"],
      }),
    };

    const events = {
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ProductionService(
      prisma as never,
      transitions as never,
      events as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.sendProofs(
        "manuscript-1",
        productionEditor,
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        productionRecordId: "production-1",
        proofFileId: "proof-file-1",
        authorProofStatus: "AWAITING_AUTHOR",
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "PROOFS",
        proofFileId: "proof-file-1",
        proofsSentAt: null,
        authorProofStatus: "NOT_SENT",
      },
      data: {
        proofsSentAt: expect.any(Date),
        authorProofStatus: "AWAITING_AUTHOR",
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "SEND_PROOFS",
      }),
    );

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        title:
          "Proof Available for Author Review - 26-JEA-0002",
        reason: expect.stringContaining(
          "Journal of Economy and its Applications (JEA)",
        ),
        recipients: [
          {
            userId: "author-user-1",
            email: "author@example.org",
            recipientType: "Author",
          },
        ],
        metadata: expect.objectContaining({
          correctedProof: false,
        }),
      }),
    );

    const proofEmailInput = transitions.apply.mock.calls[0][1];

    expect(proofEmailInput.reason).toContain(
      "Digital Trade Integration, Export Performance and Economic Growth in Small Economies",
    );
    expect(proofEmailInput.reason).toContain(
      "Prof. Ass. Dr. Fidan Qerimi",
    );
    expect(proofEmailInput.reason).toContain(
      "Ilirias Research Institute",
    );

    expect(events.dispatch).toHaveBeenCalledWith([
      "email-1",
    ]);
  });

  it("records author approval without advancing the manuscript to Ready for Publication", async () => {
    const submittingAuthor = {
      sub: "author-1",
      email: "author@example.org",
      sessionId: "author-session",
      permissions: [],
      roleKeys: [ROLE_KEYS.registeredUser],
      activeRoleKey: ROLE_KEYS.registeredUser,
      journalIds: ["journal-1"],
    };

    const proofFile = {
      id: "proof-file-1",
      versionId: "version-3",
      active: true,
      deletedAt: null,
      processingStatus: "UPLOADED",
      category: "PROOF",
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "PROOFS",
        proofFileId: proofFile.id,
        proofFile,
        authorProofStatus: "AWAITING_AUTHOR",
        manuscript: {
          id: "manuscript-1",
          manuscriptId: "26-JEA-0002",
          title:
            "Digital Trade Integration, Export Performance and Economic Growth in Small Economies",
          status: "IN_COPYEDITING",
          journalId: "journal-1",
          currentVersionId: "version-3",
          journal: {
            name: "Journal of Economy and its Applications",
            shortName: "JEA",
            publisher: "Ilirias Research Institute",
          },
          authors: [
            {
              author: {
                userId: "author-user-1",
                email: "author@example.org",
                fullName: "Arta Krasniqi",
              },
            },
          ],
        },
      }),
      updateMany: jest.fn().mockResolvedValue({
        count: 1,
      }),
    };

    const userRole = {
      findFirst: jest.fn().mockResolvedValue({
        id: "managing-editor-assignment-1",
        journalId: "journal-1",
        active: true,
        primary: true,
        user: {
          fullName: "Fidan Qerimi",
          academicTitle: "Prof. Ass. Dr.",
        },
      }),
    };

    const transaction = {
      productionRecord,
      userRole,
    };

    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: unknown) => unknown) =>
          callback(transaction),
      ),
    };

    const transitions = {
      apply: jest.fn(),
    };

    const events = {
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ProductionService(
      prisma as never,
      transitions as never,
      events as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.authorProofResponse(
        "manuscript-1",
        {
          response: "APPROVE",
        },
        submittingAuthor,
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        productionRecordId: "production-1",
        response: "APPROVE",
        authorProofStatus: "APPROVED",
      }),
    );

    expect(productionRecord.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          manuscriptId: "manuscript-1",
          status: "PROOFS",
          authorProofStatus: "AWAITING_AUTHOR",
          manuscript: expect.objectContaining({
            createdById: "author-1",
            status: "PROOFS_SENT",
          }),
        }),
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "PROOFS",
        authorProofStatus: "AWAITING_AUTHOR",
        authorProofRespondedAt: null,
      },
      data: {
        authorProofStatus: "APPROVED",
        authorProofRespondedAt: expect.any(Date),
        authorProofApprovedAt: expect.any(Date),
        authorCorrectionNotes: null,
      },
    });

    expect(transitions.apply).not.toHaveBeenCalled();
  });

  it("records author proof corrections and advances the manuscript to PROOF_CORRECTIONS_RECEIVED", async () => {
    const submittingAuthor = {
      sub: "author-1",
      email: "author@example.org",
      sessionId: "author-session",
      permissions: [],
      roleKeys: [ROLE_KEYS.registeredUser],
      activeRoleKey: ROLE_KEYS.registeredUser,
      journalIds: ["journal-1"],
    };

    const proofFile = {
      id: "proof-file-1",
      versionId: "version-3",
      active: true,
      deletedAt: null,
      processingStatus: "UPLOADED",
      category: "PROOF",
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "PROOFS",
        proofFileId: proofFile.id,
        proofFile,
        authorProofStatus: "AWAITING_AUTHOR",
        manuscript: {
          id: "manuscript-1",
          manuscriptId: "26-JEA-0002",
          title:
            "Digital Trade Integration, Export Performance and Economic Growth in Small Economies",
          status: "IN_COPYEDITING",
          journalId: "journal-1",
          currentVersionId: "version-3",
          journal: {
            name: "Journal of Economy and its Applications",
            shortName: "JEA",
            publisher: "Ilirias Research Institute",
          },
          authors: [
            {
              author: {
                userId: "author-user-1",
                email: "author@example.org",
                fullName: "Arta Krasniqi",
              },
            },
          ],
        },
      }),
      updateMany: jest.fn().mockResolvedValue({
        count: 1,
      }),
    };

    const userRole = {
      findFirst: jest.fn().mockResolvedValue({
        id: "managing-editor-assignment-1",
        journalId: "journal-1",
        active: true,
        primary: true,
        user: {
          fullName: "Fidan Qerimi",
          academicTitle: "Prof. Ass. Dr.",
        },
      }),
    };

    const transaction = {
      productionRecord,
      userRole,
    };

    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: unknown) => unknown) =>
          callback(transaction),
      ),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        recordedEmails: ["correction-email"],
      }),
    };

    const events = {
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ProductionService(
      prisma as never,
      transitions as never,
      events as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.authorProofResponse(
        "manuscript-1",
        {
          response: "REQUEST_CORRECTIONS",
          correctionNotes:
            "Please correct the affiliation on page 1.",
        },
        submittingAuthor,
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        response: "REQUEST_CORRECTIONS",
        authorProofStatus: "CORRECTIONS_REQUESTED",
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "PROOFS",
        authorProofStatus: "AWAITING_AUTHOR",
        authorProofRespondedAt: null,
      },
      data: {
        status: "CORRECTIONS_RECEIVED",
        authorProofStatus: "CORRECTIONS_REQUESTED",
        authorProofRespondedAt: expect.any(Date),
        authorCorrectionNotes:
          "Please correct the affiliation on page 1.",
        correctionsAt: expect.any(Date),
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "RECEIVE_PROOF_CORRECTIONS",
        metadata: expect.objectContaining({
          correctionNotes:
            "Please correct the affiliation on page 1.",
        }),
      }),
    );
  });

  it("hides proof response from a coauthor who is not the submitting author", async () => {
    const coauthor = {
      sub: "coauthor-2",
      email: "coauthor@example.org",
      sessionId: "coauthor-session",
      permissions: [],
      roleKeys: [ROLE_KEYS.registeredUser],
      activeRoleKey: ROLE_KEYS.registeredUser,
      journalIds: ["journal-1"],
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue(null),
    };

    const userRole = {
      findFirst: jest.fn().mockResolvedValue({
        id: "managing-editor-assignment-1",
        journalId: "journal-1",
        active: true,
        primary: true,
        user: {
          fullName: "Fidan Qerimi",
          academicTitle: "Prof. Ass. Dr.",
        },
      }),
    };

    const transaction = {
      productionRecord,
      userRole,
    };

    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: unknown) => unknown) =>
          callback(transaction),
      ),
    };

    const service = new ProductionService(
      prisma as never,
      {} as never,
      { dispatch: jest.fn() } as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.authorProofResponse(
        "manuscript-1",
        {
          response: "APPROVE",
        },
        coauthor,
      ),
    ).rejects.toBeInstanceOf(
      NotFoundException,
    );

    expect(productionRecord.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          manuscript: expect.objectContaining({
            createdById: "coauthor-2",
          }),
        }),
      }),
    );
  });

  it("marks an author-approved final proof as ready for publication", async () => {
    const proofFile = {
      id: "proof-file-final",
      versionId: "version-3",
      active: true,
      deletedAt: null,
      processingStatus: "UPLOADED",
      category: "PROOF",
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "PROOFS",
        authorProofStatus: "APPROVED",
        authorProofApprovedAt:
          new Date("2026-09-14T10:00:00.000Z"),
        proofFileId: proofFile.id,
        proofFile,
        manuscript: {
          id: "manuscript-1",
          manuscriptId: "26-JEA-0002",
          title:
            "Digital Trade Integration, Export Performance and Economic Growth in Small Economies",
          status: "IN_COPYEDITING",
          journalId: "journal-1",
          currentVersionId: "version-3",
          journal: {
            name: "Journal of Economy and its Applications",
            shortName: "JEA",
            publisher: "Ilirias Research Institute",
          },
          authors: [
            {
              author: {
                userId: "author-user-1",
                email: "author@example.org",
                fullName: "Arta Krasniqi",
              },
            },
          ],
        },
      }),
      updateMany: jest.fn().mockResolvedValue({
        count: 1,
      }),
    };

    const userRole = {
      findFirst: jest.fn().mockResolvedValue({
        id: "managing-editor-assignment-1",
        journalId: "journal-1",
        active: true,
        primary: true,
        user: {
          fullName: "Fidan Qerimi",
          academicTitle: "Prof. Ass. Dr.",
        },
      }),
    };

    const transaction = {
      productionRecord,
      userRole,
    };

    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: unknown) => unknown) =>
          callback(transaction),
      ),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        recordedEmails: ["ready-email"],
      }),
    };

    const events = {
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ProductionService(
      prisma as never,
      transitions as never,
      events as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.markReadyForPublication(
        "manuscript-1",
        productionEditor,
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        productionRecordId: "production-1",
        finalApprovedProofFileId:
          "proof-file-final",
        status: "READY",
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "PROOFS",
        authorProofStatus: "APPROVED",
        proofFileId: "proof-file-final",
        readyForPublicationAt: null,
      },
      data: {
        status: "READY",
        finalApprovedProofFileId:
          "proof-file-final",
        readyForPublicationAt: expect.any(Date),
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        action: "MARK_READY_FOR_PUBLICATION",
      }),
    );
  });

  it("publishes only a manuscript with a finalized approved proof", async () => {
    const finalApprovedProofFile = {
      id: "proof-file-final",
      active: true,
      deletedAt: null,
      processingStatus: "UPLOADED",
      category: "PROOF",
    };

    const productionRecord = {
      findFirst: jest.fn().mockResolvedValue({
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "READY",
        readyForPublicationAt:
          new Date("2026-09-14T11:00:00.000Z"),
        finalApprovedProofFileId:
          "proof-file-final",
        finalApprovedProofFile,
        publishedAt: null,
        manuscript: {
          id: "manuscript-1",
          publicationDate: null,
        },
      }),
      updateMany: jest.fn().mockResolvedValue({
        count: 1,
      }),
    };

    const manuscript = {
      updateMany: jest.fn().mockResolvedValue({
        count: 1,
      }),
    };

    const transaction = {
      productionRecord,
      manuscript,
    };

    const prisma = {
      $transaction: jest.fn(
        (callback: (tx: unknown) => unknown) =>
          callback(transaction),
      ),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        recordedEmails: ["published-email"],
      }),
    };

    const events = {
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new ProductionService(
      prisma as never,
      transitions as never,
      events as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.publishManuscript(
        "manuscript-1",
        productionEditor,
      ),
    ).resolves.toEqual(
      expect.objectContaining({
        productionRecordId: "production-1",
        finalApprovedProofFileId:
          "proof-file-final",
        status: "PUBLISHED",
      }),
    );

    expect(productionRecord.updateMany).toHaveBeenCalledWith({
      where: {
        id: "production-1",
        manuscriptId: "manuscript-1",
        status: "READY",
        publishedAt: null,
        finalApprovedProofFileId:
          "proof-file-final",
      },
      data: {
        status: "PUBLISHED",
        publishedAt: expect.any(Date),
      },
    });

    expect(manuscript.updateMany).toHaveBeenCalledWith({
      where: {
        id: "manuscript-1",
        status: "READY_FOR_PUBLICATION",
        deletedAt: null,
      },
      data: {
        publicationDate: expect.any(Date),
      },
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        action: "PUBLISH_MANUSCRIPT",
      }),
    );

    expect(events.dispatch).toHaveBeenCalledWith([
      "published-email",
    ]);
  });
});
