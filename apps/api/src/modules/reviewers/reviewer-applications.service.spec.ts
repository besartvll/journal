import { BadRequestException, NotFoundException } from "@nestjs/common";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ReviewerApplicationsService } from "./reviewer-applications.service";

jest.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: jest.fn(),
}));

const mockedGetSignedUrl = jest.mocked(getSignedUrl);

const USER = {
  sub: "11111111-1111-4111-8111-111111111111",
  email: "reviewer@example.org",
  sessionId: "session-1",
  permissions: [],
  roleKeys: ["AUTHOR"],
  activeRoleKey: "AUTHOR",
  journalIds: [],
};

const APPLICATION_ID = "22222222-2222-4222-8222-222222222222";

const DOCUMENT_ID = "33333333-3333-4333-8333-333333333333";

const CHECKSUM = "a".repeat(64);

function editableApplication() {
  return {
    id: APPLICATION_ID,
    userId: USER.sub,
    status: "DRAFT",
    deletedAt: null,
  };
}

function pendingDocument() {
  return {
    id: DOCUMENT_ID,
    applicationId: APPLICATION_ID,
    documentType: "CV",
    originalFilename: "academic-cv.pdf",
    generatedStorageFilename: "generated-academic-cv.pdf",
    mimeType: "application/pdf",
    sizeBytes: BigInt(1234),
    checksum: CHECKSUM,
    storagePath: `reviewer-applications/${APPLICATION_ID}/cv/generated-academic-cv.pdf`,
    active: false,
    uploadedAt: new Date(),
    deletedAt: null,
  };
}

describe("ReviewerApplicationsService CV workflow", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    process.env.S3_BUCKET = "test-bucket";
    process.env.S3_REGION = "us-east-1";
    process.env.S3_ENDPOINT = "http://localhost:9000";
    process.env.S3_FORCE_PATH_STYLE = "true";
    process.env.S3_ACCESS_KEY = "test-access";
    process.env.S3_SECRET_KEY = "test-secret";

    mockedGetSignedUrl.mockResolvedValue("http://storage.example/signed-url");
  });

  it("rejects unsupported CV MIME types", async () => {
    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue(editableApplication()),
      },
      reviewerApplicationDocument: {
        create: jest.fn(),
      },
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      {} as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    await expect(
      service.initiateCvUpload(
        APPLICATION_ID,
        {
          filename: "cv.txt",
          mimeType: "text/plain",
          sizeBytes: 1234,
          checksum: CHECKSUM,
        },
        USER as never,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.reviewerApplicationDocument.create).not.toHaveBeenCalled();
  });

  it("creates a pending CV document and returns a signed upload URL", async () => {
    const created = pendingDocument();

    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue(editableApplication()),
      },
      reviewerApplicationDocument: {
        create: jest.fn().mockResolvedValue(created),
      },
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      {} as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    const result = await service.initiateCvUpload(
      APPLICATION_ID,
      {
        filename: "academic-cv.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1234,
        checksum: CHECKSUM,
      },
      USER as never,
    );

    expect(prisma.reviewerApplicationDocument.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        applicationId: APPLICATION_ID,
        documentType: "CV",
        originalFilename: "academic-cv.pdf",
        mimeType: "application/pdf",
        sizeBytes: BigInt(1234),
        checksum: CHECKSUM,
        active: false,
      }),
    });

    expect(mockedGetSignedUrl).toHaveBeenCalledTimes(1);

    expect(result.uploadUrl).toBe("http://storage.example/signed-url");

    expect(result.document.sizeBytes).toBe(1234);

    expect(result.headers).toEqual(
      expect.objectContaining({
        "Content-Type": "application/pdf",
        "x-amz-meta-sha256": CHECKSUM,
      }),
    );
  });

  it("rejects finalization when the pending CV does not exist", async () => {
    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue(editableApplication()),
      },
      reviewerApplicationDocument: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      {} as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    await expect(
      service.finalizeCvUpload(
        APPLICATION_ID,
        DOCUMENT_ID,
        { checksum: CHECKSUM },
        USER as never,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("rejects finalization when uploaded CV size differs from the pending document", async () => {
    const document = pendingDocument();

    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue(editableApplication()),
      },
      reviewerApplicationDocument: {
        findFirst: jest.fn().mockResolvedValue(document),
      },
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 999,
        ContentType: "application/pdf",
        Metadata: {
          sha256: CHECKSUM,
        },
      }),
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      storage as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    await expect(
      service.finalizeCvUpload(
        APPLICATION_ID,
        DOCUMENT_ID,
        { checksum: CHECKSUM },
        USER as never,
      ),
    ).rejects.toThrow("Uploaded CV size does not match");
  });

  it("rejects finalization when uploaded CV MIME type differs", async () => {
    const document = pendingDocument();

    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue(editableApplication()),
      },
      reviewerApplicationDocument: {
        findFirst: jest.fn().mockResolvedValue(document),
      },
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1234,
        ContentType: "application/msword",
        Metadata: {
          sha256: CHECKSUM,
        },
      }),
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      storage as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    await expect(
      service.finalizeCvUpload(
        APPLICATION_ID,
        DOCUMENT_ID,
        { checksum: CHECKSUM },
        USER as never,
      ),
    ).rejects.toThrow("Uploaded CV type does not match");
  });

  it("rejects finalization when checksum verification fails", async () => {
    const document = pendingDocument();

    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue(editableApplication()),
      },
      reviewerApplicationDocument: {
        findFirst: jest.fn().mockResolvedValue(document),
      },
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1234,
        ContentType: "application/pdf",
        Metadata: {
          sha256: "b".repeat(64),
        },
      }),
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      storage as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    await expect(
      service.finalizeCvUpload(
        APPLICATION_ID,
        DOCUMENT_ID,
        { checksum: CHECKSUM },
        USER as never,
      ),
    ).rejects.toThrow("Uploaded CV checksum could not be verified");
  });

  it("finalizes the new CV and deactivates the previously active CV", async () => {
    const document = pendingDocument();

    const finalized = {
      ...document,
      active: true,
      deletedAt: null,
    };

    const tx = {
      reviewerApplicationDocument: {
        updateMany: jest.fn().mockResolvedValue({
          count: 1,
        }),
        update: jest.fn().mockResolvedValue(finalized),
      },
    };

    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue(editableApplication()),
      },
      reviewerApplicationDocument: {
        findFirst: jest.fn().mockResolvedValue(document),
      },
      $transaction: jest.fn((callback) => callback(tx)),
    };

    const storage = {
      headObject: jest.fn().mockResolvedValue({
        ContentLength: 1234,
        ContentType: "application/pdf",
        Metadata: {
          sha256: CHECKSUM,
        },
      }),
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      storage as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    const result = await service.finalizeCvUpload(
      APPLICATION_ID,
      DOCUMENT_ID,
      { checksum: CHECKSUM },
      USER as never,
    );

    expect(tx.reviewerApplicationDocument.updateMany).toHaveBeenCalledWith({
      where: {
        applicationId: APPLICATION_ID,
        documentType: "CV",
        active: true,
        deletedAt: null,
      },
      data: {
        active: false,
        deletedAt: expect.any(Date),
      },
    });

    expect(tx.reviewerApplicationDocument.update).toHaveBeenCalledWith({
      where: {
        id: DOCUMENT_ID,
      },
      data: {
        active: true,
        deletedAt: null,
      },
    });

    expect(result.active).toBe(true);
    expect(result.sizeBytes).toBe(1234);
  });

  it("returns a signed CV download URL to the application owner", async () => {
    const document = {
      ...pendingDocument(),
      active: true,
    };

    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue({
          ...editableApplication(),
          jelCodes: [],
          representativePublications: [],
          documents: [document],
          reviewedBy: null,
          reviewer: null,
        }),
      },
      reviewerApplicationDocument: {
        findFirst: jest.fn().mockResolvedValue(document),
      },
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      {} as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    const result = await service.getOwnCvSignedUrl(
      APPLICATION_ID,
      USER as never,
    );

    expect(result.url).toBe("http://storage.example/signed-url");

    expect(result.expiresIn).toBe(300);
    expect(result.document.id).toBe(DOCUMENT_ID);
    expect(result.document.sizeBytes).toBe(1234);
  });

  it("returns a signed CV download URL to editorial staff", async () => {
    const document = {
      ...pendingDocument(),
      active: true,
    };

    const prisma = {
      reviewerApplication: {
        findFirst: jest.fn().mockResolvedValue({
          ...editableApplication(),
          jelCodes: [],
          representativePublications: [],
          documents: [document],
          reviewedBy: null,
          reviewer: null,
        }),
      },
      reviewerApplicationDocument: {
        findFirst: jest.fn().mockResolvedValue(document),
      },
    };

    const service = new ReviewerApplicationsService(
      prisma as never,
      {} as never,

      { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
    );

    const result = await service.getEditorialCvSignedUrl(APPLICATION_ID, {
      ...USER,
      activeRoleKey: "MANAGING_EDITOR",
      activeJournalId: "journal-1",
      journalIds: ["journal-1"],
    } as never);

    expect(result.url).toBe("http://storage.example/signed-url");

    expect(result.expiresIn).toBe(300);
    expect(result.document.id).toBe(DOCUMENT_ID);
  });
});
