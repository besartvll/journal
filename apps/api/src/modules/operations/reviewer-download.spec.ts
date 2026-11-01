jest.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl: jest.fn() }));
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { FilesController } from "./files.controller";

describe("Reviewer downloads of inherited version files", () => {
  const reviewer = {
    sub: "reviewer",
    activeRoleKey: "REVIEWER",
    roleKeys: ["REVIEWER"],
    permissions: ["manuscripts.view_assigned"],
    journalIds: ["journal"],
  };
  function setup(linked: boolean) {
    const prisma = {
      manuscriptFile: {
        findFirst: jest.fn().mockResolvedValue({
          id: "file",
          manuscriptId: "manuscript",
          versionId: "upload-version",
          originalFilename: "author-name.docx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          storagePath: "private/source.docx",
          category: "ANONYMOUS_MANUSCRIPT",
          processingStatus: "APPROVED",
          reviewerApprovedAt: new Date(),
        }),
      },
      reviewerAssignment: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ versionId: "assigned-version" }),
      },
      manuscriptVersionFile: {
        findFirst: jest.fn().mockResolvedValue(linked ? { id: "link" } : null),
      },
      manuscript: {
        findFirst: jest.fn().mockResolvedValue({ id: "manuscript" }),
      },
    };
    const audit = { log: jest.fn() };
    return {
      prisma,
      audit,
      controller: new FilesController(
        prisma as never,
        audit as never,
        {} as never,
      ),
    };
  }
  beforeEach(() => {
    jest.clearAllMocks();
    (getSignedUrl as jest.Mock).mockResolvedValue(
      "https://storage.invalid/signed",
    );
  });
  it("signs a file inherited into the accepted reviewer's assigned version using an anonymous filename", async () => {
    const { controller, prisma } = setup(true);
    await expect(
      controller.signedUrl("file", reviewer as never),
    ).resolves.toEqual({
      url: "https://storage.invalid/signed",
      expiresIn: 300,
    });
    const query = prisma.manuscript.findFirst.mock.calls[0][0];
    expect(
      query.where.OR.some(
        (scope: { reviewerAssignments?: { some: { versionId: string } } }) =>
          scope.reviewerAssignments?.some.versionId === "assigned-version",
      ),
    ).toBe(true);
    const command = (getSignedUrl as jest.Mock).mock.calls[0][1];
    expect(command.input.ResponseContentDisposition).toContain(
      "manuscript.docx",
    );
    expect(command.input.ResponseContentDisposition).not.toContain(
      "author-name",
    );
  });
  it("refuses a file from another version that was not inherited into the assigned version", async () => {
    const { controller, audit } = setup(false);
    await expect(
      controller.signedUrl("file", reviewer as never),
    ).rejects.toMatchObject({ status: 404 });
    expect(getSignedUrl).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });
});
