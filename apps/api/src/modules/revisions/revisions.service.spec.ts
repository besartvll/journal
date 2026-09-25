import {
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { RevisionsService } from "./revisions.service";

const authorUser = {
  sub: "author-1",
  email: "author@example.org",
  sessionId: "session-1",
  permissions: [PERMISSIONS.revisionsSubmit],
  roleKeys: [ROLE_KEYS.author],
  activeRoleKey: ROLE_KEYS.author,
  journalIds: ["journal-1"],
};

describe("RevisionsService", () => {
  it("creates a new revision draft and inherits only valid files", async () => {
    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          title: "Test manuscript",
          abstract: "Test abstract",
          currentVersionId: "version-1",
          currentVersion: {
            id: "version-1",
            metadataSnapshot: {
              seed: true,
            },
            files: [],
            versionFiles: [
              {
                manuscriptFile: {
                  id: "file-uploaded",
                  active: true,
                  deletedAt: null,
                  processingStatus: "UPLOADED",
                },
              },
              {
                manuscriptFile: {
                  id: "file-approved",
                  active: true,
                  deletedAt: null,
                  processingStatus: "APPROVED",
                },
              },
              {
                manuscriptFile: {
                  id: "file-rejected",
                  active: true,
                  deletedAt: null,
                  processingStatus: "REJECTED",
                },
              },
              {
                manuscriptFile: {
                  id: "file-pending",
                  active: true,
                  deletedAt: null,
                  processingStatus: "PENDING_UPLOAD",
                },
              },
            ],
          },
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      revisionRequest: {
        findFirst: jest.fn().mockResolvedValue({
          id: "revision-1",
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          status: "Requested",
        }),
      },
      manuscriptVersion: {
        findFirst: jest.fn().mockResolvedValue({
          versionNumber: 1,
        }),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: "version-2",
            ...data,
          }),
        ),
      },
      manuscriptVersionFile: {
        createMany: jest.fn().mockResolvedValue({
          count: 2,
        }),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const service = new RevisionsService(
      prisma as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
      { apply: jest.fn() } as never,
      { dispatch: jest.fn() } as never,
      {
        continueRevisionAutomatically: jest.fn().mockResolvedValue({
          recordedEmails: [],
        }),
      } as never,
    );

    const result = await service.startRevision(
      "manuscript-1",
      authorUser,
    );

    expect(transaction.manuscriptVersion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        manuscriptId: "manuscript-1",
        versionNumber: 2,
        versionId: "26-JEA-0001-002",
        status: "DRAFT",
        submittedById: "author-1",
      }),
    });

    expect(
      transaction.manuscriptVersionFile.createMany,
    ).toHaveBeenCalledWith({
      data: [
        {
          manuscriptVersionId: "version-2",
          manuscriptFileId: "file-uploaded",
          inherited: true,
        },
        {
          manuscriptVersionId: "version-2",
          manuscriptFileId: "file-approved",
          inherited: true,
        },
      ],
      skipDuplicates: true,
    });

    expect(transaction.manuscript.update).toHaveBeenCalledWith({
      where: {
        id: "manuscript-1",
      },
      data: {
        currentVersionId: "version-2",
        updatedById: "author-1",
      },
    });

    expect(result).toEqual(
      expect.objectContaining({
        id: "version-2",
        versionNumber: 2,
        versionId: "26-JEA-0001-002",
        status: "DRAFT",
      }),
    );
  });

  it("rejects creating a second revision draft for the same request", async () => {
    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          title: "Test manuscript",
          abstract: "Test abstract",
          currentVersionId: "version-2",
          currentVersion: {
            id: "version-2",
            metadataSnapshot: {},
            files: [],
            versionFiles: [],
          },
        }),
      },
      revisionRequest: {
        findFirst: jest.fn().mockResolvedValue({
          id: "revision-1",
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          status: "Requested",
        }),
      },
      manuscriptVersion: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const service = new RevisionsService(
      prisma as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
      { apply: jest.fn() } as never,
      { dispatch: jest.fn() } as never,
      {
        continueRevisionAutomatically: jest.fn().mockResolvedValue({
          recordedEmails: [],
        }),
      } as never,
    );

    await expect(
      service.startRevision("manuscript-1", authorUser),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(transaction.manuscriptVersion.create).not.toHaveBeenCalled();
  });

  it("submits a revision, locks the new version and closes the request", async () => {
    const submittedRequest = {
      id: "revision-1",
      manuscriptId: "manuscript-1",
      versionId: "version-1",
      versionNumber: 1,
      status: "Submitted",
      authorResponseLetterFileId: "response-file",
      cleanManuscriptFileId: "clean-file",
    };

    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          currentVersionId: "version-2",
          handlingEditorId: "handling-editor-1",
          journal: {
            contactEmail: "journal@example.org",
          },
          currentVersion: {
            id: "version-2",
            versionNumber: 2,
            status: "DRAFT",
          },
        }),
      },
      revisionRequest: {
        findFirst: jest.fn().mockResolvedValue({
          id: "revision-1",
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          status: "Requested",
        }),
        update: jest.fn().mockResolvedValue(submittedRequest),
      },
      manuscriptVersionFile: {
        findMany: jest.fn().mockResolvedValue([
          {
            manuscriptFile: {
              id: "response-file",
              category: "AUTHOR_RESPONSE_LETTER",
            },
          },
          {
            manuscriptFile: {
              id: "clean-file",
              category: "CLEAN_REVISION",
            },
          },
        ]),
      },
      manuscriptVersion: {
        update: jest.fn().mockResolvedValue({}),
      },
      user: {
        findUnique: jest.fn().mockResolvedValue({
          email: "handling.editor@example.org",
        }),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const transitions = {
      apply: jest.fn().mockResolvedValue({
        manuscript: {
          id: "manuscript-1",
          status: "REVISION_SUBMITTED",
          currentVersionId: "version-2",
        },
        recordedEmails: [],
      }),
    };

    const audit = {
      log: jest.fn().mockResolvedValue({}),
    };

    const communications = {
      logSystemEmail: jest.fn().mockResolvedValue({}),
    };

    const events = {
      dispatch: jest.fn().mockResolvedValue(undefined),
    };

    const service = new RevisionsService(
      prisma as never,
      audit as never,
      communications as never,
      transitions as never,
      events as never,
      {
        continueRevisionAutomatically: jest.fn().mockResolvedValue({
          recordedEmails: [],
        }),
      } as never,
    );

    const result = await service.submitRevision(
      "manuscript-1",
      authorUser,
    );

    expect(transaction.manuscriptVersionFile.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          manuscriptVersionId: "version-2",
          inherited: false,
          manuscriptFile: expect.objectContaining({
            processingStatus: {
              in: ["UPLOADED", "APPROVED"],
            },
          }),
        }),
      }),
    );

    expect(transaction.manuscriptVersion.update).toHaveBeenCalledWith({
      where: {
        id: "version-2",
      },
      data: expect.objectContaining({
        status: "REVISION_SUBMITTED",
        submittedById: "author-1",
        lockedAt: expect.any(Date),
      }),
    });

    expect(transaction.revisionRequest.update).toHaveBeenCalledWith({
      where: {
        id: "revision-1",
      },
      data: expect.objectContaining({
        status: "Submitted",
        revisedManuscriptReceivedAt: expect.any(Date),
        authorResponseLetterFileId: "response-file",
        cleanManuscriptFileId: "clean-file",
      }),
    });

    expect(transitions.apply).toHaveBeenCalledWith(
      transaction,
      expect.objectContaining({
        manuscriptId: "manuscript-1",
        action: "SUBMIT_REVISION",
      }),
    );

    expect(events.dispatch).toHaveBeenCalledWith([]);
    expect(communications.logSystemEmail).toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalled();

    expect(result).toEqual(submittedRequest);
  });

  it("rejects revision submission when the clean revised manuscript is missing", async () => {
    const transaction = {
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({
          id: "manuscript-1",
          manuscriptId: "26-JEA-0001",
          currentVersionId: "version-2",
          handlingEditorId: "handling-editor-1",
          journal: {
            contactEmail: "journal@example.org",
          },
          currentVersion: {
            id: "version-2",
            versionNumber: 2,
            status: "DRAFT",
          },
        }),
      },
      revisionRequest: {
        findFirst: jest.fn().mockResolvedValue({
          id: "revision-1",
          manuscriptId: "manuscript-1",
          versionId: "version-1",
          status: "Requested",
        }),
        update: jest.fn(),
      },
      manuscriptVersionFile: {
        findMany: jest.fn().mockResolvedValue([
          {
            manuscriptFile: {
              id: "response-file",
              category: "AUTHOR_RESPONSE_LETTER",
            },
          },
        ]),
      },
      manuscriptVersion: {
        update: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((callback) => callback(transaction)),
    };

    const service = new RevisionsService(
      prisma as never,
      { log: jest.fn() } as never,
      { logSystemEmail: jest.fn() } as never,
      { apply: jest.fn() } as never,
      { dispatch: jest.fn() } as never,
      {
        continueRevisionAutomatically: jest.fn().mockResolvedValue({
          recordedEmails: [],
        }),
      } as never,
    );

    await expect(
      service.submitRevision("manuscript-1", authorUser),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.manuscriptVersion.update).not.toHaveBeenCalled();
    expect(transaction.revisionRequest.update).not.toHaveBeenCalled();
  });
});
