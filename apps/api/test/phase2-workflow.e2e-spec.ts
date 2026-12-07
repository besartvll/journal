import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { hash } from "argon2";
import { createHash } from "node:crypto";
import JSZip from "jszip";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { assertAuditDatabase } from "./assert-audit-database";
import { IssuePublicationProcessor } from "../src/modules/journals/issue-publication.processor";

const password = process.env.E2E_PASSWORD ?? "ChangeMe123!";

describe("Phase 2 editorial workflow", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let manuscriptId: string | undefined;
  const temporaryUserIds: string[] = [];
  const workflowEntityIds: string[] = [];

  beforeAll(async () => {
    assertAuditDatabase();
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix("api");
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    try {
      if (manuscriptId) {
        await prisma.notification.deleteMany({
          where: { entityId: { in: [manuscriptId, ...workflowEntityIds] } },
        });
        await prisma.auditLog.deleteMany({ where: { manuscriptId } });
        await prisma.communicationLog.deleteMany({ where: { manuscriptId } });
        await prisma.integrationTask.deleteMany({ where: { manuscriptId } });
        await prisma.publishedArticle.deleteMany({ where: { manuscriptId } });
        await prisma.manuscript.update({
          where: { id: manuscriptId },
          data: { currentVersionId: null, correspondingAuthorId: null },
        });
        await prisma.manuscript.delete({ where: { id: manuscriptId } });
      }
      for (const userId of temporaryUserIds) {
        await prisma.notification.deleteMany({ where: { userId } });
        await prisma.auditLog.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userRole.deleteMany({ where: { userId } });
        await prisma.reviewer.deleteMany({ where: { userId } });
        await prisma.user.delete({ where: { id: userId } });
      }
    } finally {
      await app?.close();
    }
  });

  it("lists, searches, and filters the official JEL hierarchy", async () => {
    const author = await login("author@example.org");

    const byCode = await api(author.token)
      .get("/api/jel-codes?q=C38")
      .expect(200);
    expect(byCode.body).toContainEqual(
      expect.objectContaining({ code: "C38", level: 3, parentCode: "C3" }),
    );

    const byLabel = await api(author.token)
      .get("/api/jel-codes?q=Classification%20Methods")
      .expect(200);
    expect(byLabel.body).toContainEqual(
      expect.objectContaining({ code: "C38" }),
    );

    const children = await api(author.token)
      .get("/api/jel-codes?level=3&parentCode=c3")
      .expect(200);
    expect(children.body.length).toBeGreaterThan(1);
    expect(
      children.body.every(
        (entry: { level: number; parentCode: string }) =>
          entry.level === 3 && entry.parentCode === "C3",
      ),
    ).toBe(true);
    const codes = children.body.map((entry: { code: string }) => entry.code);
    expect(codes).toEqual([...codes].sort());
  });

  it("moves a real manuscript from draft through review, acceptance, production, author proofs and publication", async () => {
    const author = await login("author@example.org");
    const manager = await login("managing.editor@example.org");
    const handlingEditor = await login("handling.editor@example.org");
    const editorInChief = await login("editor.in.chief@example.org");
    const journal = await prisma.journal.findFirstOrThrow({
      where: { active: true, shortName: "JEA" },
      include: { articleTypes: { where: { active: true }, take: 1 } },
    });
    const handlingEditorUser = await prisma.user.findUniqueOrThrow({
      where: { email: "handling.editor@example.org" },
    });
    const reviewers = await Promise.all([
      createReviewer("phase2-reviewer-one", journal.id),
      createReviewer("phase2-reviewer-two", journal.id),
      createReviewer("phase2-reviewer-replacement", journal.id),
    ]);
    const reviewerSessions = await Promise.all(
      reviewers.map((reviewer) => login(reviewer.email)),
    );

    const created = await api(author.token)
      .post("/api/manuscripts")
      .send({
        journalId: journal.id,
        articleTypeId: journal.articleTypes[0].id,
        title: "Phase Two Integrated Editorial Workflow Test",
      })
      .expect(201);
    const createdManuscriptId = created.body.id as string;
    manuscriptId = createdManuscriptId;
    let versionId = created.body.currentVersion.id as string;

    const oneCodeDraft = await api(author.token)
      .patch(`/api/manuscripts/${manuscriptId}`)
      .send({ jelCodes: ["A10"] })
      .expect(200);
    expect(oneCodeDraft.body.jelCodes).toHaveLength(1);

    const incompleteFinal = await api(author.token)
      .post(`/api/manuscripts/${manuscriptId}/submit`)
      .send({})
      .expect(400);
    expect(incompleteFinal.body.errors.jelCodes).toContain(
      "Select at least two JEL codes.",
    );

    for (const invalidCodes of [
      ["A"],
      ["A1"],
      ["ZZZ"],
      ["C38", "C38"],
      ["A10", "A11", "A12", "A13", "B10", "B11"],
    ]) {
      const invalid = await api(author.token)
        .patch(`/api/manuscripts/${manuscriptId}`)
        .send({ jelCodes: invalidCodes })
        .expect(400);
      expect(invalid.body.errors.jelCodes[0]).toEqual(expect.any(String));
    }

    const invalidOrcid = await api(author.token)
      .patch(`/api/manuscripts/${manuscriptId}`)
      .send({
        authors: [
          {
            firstName: "Arta",
            lastName: "Krasniqi",
            email: "author@example.org",
            institution: "University of Pristina",
            country: "Kosovo",
            orcid: "0000-0002-1825-0098",
            authorOrder: 1,
            role: "Corresponding Author",
            isCorresponding: true,
          },
        ],
      })
      .expect(400);
    expect(invalidOrcid.body.errors.orcid).toContain(
      "ORCID checksum is invalid.",
    );

    const abstract =
      "This integration manuscript verifies the complete Phase Two editorial workflow, including secure submission, editorial screening, reviewer replacement, double-blind access, and structured final reports without entering editorial decision or production stages.";
    const updated = await api(author.token)
      .patch(`/api/manuscripts/${manuscriptId}`)
      .send({
        title: "Phase Two Integrated Editorial Workflow Test",
        abstract,
        keywords: ["editorial workflow", "peer review"],
        jelCodes: ["C38", "F30"],
        authors: [
          {
            firstName: "Arta",
            lastName: "Krasniqi",
            email: "author@example.org",
            institution: "University of Pristina",
            country: "Kosovo",
            orcid: "https://orcid.org/0000-0002-1825-0097/",
            authorOrder: 1,
            role: "Corresponding Author",
            isCorresponding: true,
          },
          {
            firstName: "Test",
            lastName: "Coauthor",
            email: `phase2-coauthor-${Date.now()}@example.org`,
            institution: "Editorial Workflow Institute",
            country: "Kosovo",
            authorOrder: 2,
            role: "Co-author",
            isCorresponding: false,
          },
        ],
        coverLetter: "Please consider this manuscript for peer review.",
        ethicalDeclarations: "No human or animal subjects were involved.",
        fundingInformation: "No external funding.",
        conflictOfInterest: "The authors declare no conflicts of interest.",
        dataAvailability:
          "Test data are available from the corresponding author.",
        originalityConfirmed: true,
        notUnderReviewElsewhere: true,
      })
      .expect(200);
    expect(updated.body.jelCodes).toHaveLength(2);
    expect(updated.body.authors[0].orcidSnapshot).toBe("0000-0002-1825-0097");

    const sourceDocx = await minimalDocx();
    const checksum = createHash("sha256").update(sourceDocx).digest("hex");
    const initiated = await api(author.token)
      .post(`/api/files/manuscript/${manuscriptId}/initiate-upload`)
      .send({
        versionId,
        filename: "anonymous-manuscript.docx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sizeBytes: sourceDocx.length,
        category: "ANONYMOUS_MANUSCRIPT",
        checksum,
      })
      .expect(201);
    expect(
      (
        await fetch(initiated.body.uploadUrl, {
          method: "PUT",
          headers: initiated.body.headers,
          body: new Uint8Array(sourceDocx),
        })
      ).ok,
    ).toBe(true);
    const finalized = await api(author.token)
      .post(`/api/files/${initiated.body.file.id}/finalize-upload`)
      .send({ checksum, metadataSanitizationConfirmed: true })
      .expect(201);
    const originalAnonymousFile = finalized.body;
    const originalTitlePage = await authorUpload(
      author.token,
      manuscriptId!,
      versionId,
      "TITLE_PAGE",
      "title-page.docx",
      sourceDocx,
    );
    const identifyingSupplement = await authorUpload(
      author.token,
      manuscriptId!,
      versionId,
      "IDENTIFYING_SUPPLEMENTARY",
      "author-biographies.docx",
      sourceDocx,
    );

    const submitted = await api(author.token)
      .post(`/api/manuscripts/${manuscriptId}/submit`)
      .send({})
      .expect(201);
    expect(submitted.body.status).toBe("SUBMITTED");

    const returned = await api(manager.token)
      .post("/api/editorial-screening")
      .send({
        manuscriptId,
        completenessPassed: true,
        scopePassed: true,
        anonymizationPassed: false,
        ethicsPassed: true,
        conflictPassed: true,
        plagiarismPassed: true,
        filesPassed: false,
        formattingPassed: false,
        outcome: "RETURN_FOR_CORRECTION",
        message: "Replace the anonymous manuscript and title page.",
      })
      .expect(201);
    versionId = returned.body.correctionVersionId;
    expect(versionId).toEqual(expect.any(String));

    await api(author.token)
      .patch(`/api/manuscripts/${manuscriptId}`)
      .send({ title: "Corrected empirical effects of regional trade policy" })
      .expect(200);
    await api(author.token)
      .post(`/api/manuscripts/${manuscriptId}/submit`)
      .send({})
      .expect((response) => {
        if (response.status !== 201)
          throw new Error(JSON.stringify(response.body));
      })
      .expect(201);

    await api(manager.token)
      .post("/api/editorial-screening")
      .send({
        manuscriptId,
        completenessPassed: true,
        scopePassed: true,
        anonymizationPassed: true,
        ethicsPassed: true,
        conflictPassed: true,
        plagiarismPassed: true,
        filesPassed: true,
        formattingPassed: true,
        plagiarismNotes: "No material overlap detected in the test fixture.",
        outcome: "PROCEED_TO_REVIEW",
        message: "Screening passed; assign a Handling Editor.",
      })
      .expect(201);

    await api(manager.token)
      .post(`/api/editor-assignments/manuscript/${manuscriptId}`)
      .send({ handlingEditorId: handlingEditorUser.id })
      .expect(201);

    await api(handlingEditor.token)
      .post(
        `/api/editorial-recommendations/manuscript/${manuscriptId}/initial-review/start`,
      )
      .send({})
      .expect(201);
    const round = await api(handlingEditor.token)
      .post(`/api/review-rounds/manuscript/${manuscriptId}/start`)
      .send({ requiredReviewCount: 2 })
      .expect(201);
    workflowEntityIds.push(round.body.id);

    const assignments = [];
    for (const reviewer of reviewers.slice(0, 2)) {
      const invited = await api(handlingEditor.token)
        .post("/api/reviewer-assignments/invite")
        .send({
          manuscriptId,
          versionId,
          reviewRoundId: round.body.id,
          reviewerId: reviewer.reviewerId,
        })
        .expect(201);
      assignments.push(invited.body);
      workflowEntityIds.push(invited.body.id);
    }
    expect(
      (
        await prisma.manuscript.findUniqueOrThrow({
          where: { id: manuscriptId },
        })
      ).status,
    ).toBe("REVIEWERS_INVITED");

    await api(reviewerSessions[0].token)
      .patch(`/api/reviewer-assignments/${assignments[0].id}/respond`)
      .send({
        response: "ACCEPTED",
        conflictOfInterestDeclaration: "No conflict of interest.",
        confidentialityAgreementAccepted: true,
      })
      .expect(200);
    await api(reviewerSessions[1].token)
      .patch(`/api/reviewer-assignments/${assignments[1].id}/respond`)
      .send({
        response: "DECLINED",
        declineReason: "Current workload prevents a timely review.",
        conflictOfInterestDeclaration: "No conflict of interest.",
        confidentialityAgreementAccepted: false,
      })
      .expect(200);

    const replacement = await api(handlingEditor.token)
      .patch(`/api/reviewer-assignments/${assignments[1].id}/replace`)
      .send({
        reviewerId: reviewers[2].reviewerId,
        reason: "Replace the Reviewer who declined the invitation.",
      })
      .expect(200);
    workflowEntityIds.push(replacement.body.id);
    await api(reviewerSessions[2].token)
      .patch(`/api/reviewer-assignments/${replacement.body.id}/respond`)
      .send({
        response: "ACCEPTED",
        conflictOfInterestDeclaration: "No conflict of interest.",
        confidentialityAgreementAccepted: true,
      })
      .expect(200);

    const blindManuscript = await api(reviewerSessions[0].token)
      .get(`/api/manuscripts/${manuscriptId}`)
      .expect(200);
    expect(blindManuscript.body.authors).toEqual([]);
    expect(blindManuscript.body.createdById).toBeNull();
    expect(blindManuscript.body.coverLetter).toBeNull();
    const reviewerFiles = await api(reviewerSessions[0].token)
      .get(`/api/files/manuscript/${manuscriptId}`)
      .expect(200);
    expect(reviewerFiles.body.map((file: { id: string }) => file.id)).toEqual([
      originalAnonymousFile.id,
    ]);
    expect(reviewerFiles.body[0]).toEqual(
      expect.objectContaining({ downloadName: "manuscript.docx" }),
    );
    for (const hidden of [
      "originalFilename",
      "uploadedById",
      "storagePath",
      "checksum",
      "metadata",
    ]) {
      expect(reviewerFiles.body[0]).not.toHaveProperty(hidden);
    }
    await api(reviewerSessions[0].token)
      .get(`/api/files/${originalTitlePage.id}/signed-url`)
      .expect(404);
    await api(reviewerSessions[0].token)
      .get(`/api/files/${identifyingSupplement.id}/signed-url`)
      .expect(404);
    const download = await api(reviewerSessions[0].token)
      .get(`/api/files/${originalAnonymousFile.id}/signed-url`)
      .expect(200);
    expect(download.body.expiresIn).toBe(300);
    const downloaded = Buffer.from(
      await (await fetch(download.body.url)).arrayBuffer(),
    );
    expect(createHash("sha256").update(downloaded).digest("hex")).toBe(
      checksum,
    );

    const reportInput = {
      recommendation: "MAJOR_REVISION",
      overallAssessment: "A valuable study with revisions required.",
      originalityAssessment: "The contribution is sufficiently original.",
      methodologyAssessment: "Additional robustness checks are needed.",
      literatureReviewAssessment: "The relevant literature is covered.",
      clarityStructureAssessment: "The manuscript is clearly structured.",
      academicContributionAssessment: "The study contributes to the field.",
      ethicsConcerns: "No ethics concerns identified.",
      commentsToAuthors: "Please add the requested robustness checks.",
      confidentialCommentsToEditor:
        "The revision should be externally checked.",
      conflictOfInterestDeclaration: "No conflict of interest.",
      answers: [],
    };
    await api(reviewerSessions[0].token)
      .post("/api/review-reports")
      .send({ ...reportInput, assignmentId: assignments[0].id, draft: true })
      .expect(201);
    const reportOne = await api(reviewerSessions[0].token)
      .post("/api/review-reports")
      .send({ ...reportInput, assignmentId: assignments[0].id, draft: false })
      .expect(201);
    workflowEntityIds.push(reportOne.body.id);
    await api(reviewerSessions[0].token)
      .post("/api/review-reports")
      .send({ ...reportInput, assignmentId: assignments[0].id, draft: false })
      .expect(409);

    const reportTwo = await api(reviewerSessions[2].token)
      .post("/api/review-reports")
      .send({
        ...reportInput,
        recommendation: "MINOR_REVISION",
        assignmentId: replacement.body.id,
        draft: false,
      })
      .expect(201);
    workflowEntityIds.push(reportTwo.body.id);

    const completed = await prisma.manuscript.findUniqueOrThrow({
      where: { id: manuscriptId },
      include: { reviewRounds: true },
    });
    expect(completed.status).toBe("REVIEWS_COMPLETED");
    expect(completed.reviewRounds[0].status).toBe("REVIEWS_COMPLETED");

    await api(handlingEditor.token)
      .post(`/api/editorial-recommendations/manuscript/${manuscriptId}`)
      .send({
        recommendation: "ACCEPT",
        rationale:
          "The completed peer reviews support acceptance of the manuscript.",
      })
      .expect(201);

    const recommended = await prisma.manuscript.findUniqueOrThrow({
      where: { id: manuscriptId },
      include: {
        reviewRounds: {
          orderBy: { roundNumber: "desc" },
          take: 1,
        },
      },
    });

    expect(recommended.status).toBe("AWAITING_EDITORIAL_DECISION");
    expect(recommended.reviewRounds[0].status).toBe("REVIEWS_COMPLETED");
    expect(recommended.reviewRounds[0].handlingEditorRecommendation).toBe(
      "ACCEPT",
    );
    expect(recommended.reviewRounds[0].handlingEditorRationale).toBe(
      "The completed peer reviews support acceptance of the manuscript.",
    );
    expect(recommended.reviewRounds[0].handlingEditorRecommendedById).toBe(
      handlingEditor.userId,
    );
    expect(
      recommended.reviewRounds[0].handlingEditorRecommendedAt,
    ).not.toBeNull();

    await api(handlingEditor.token)
      .post(`/api/editorial-recommendations/manuscript/${manuscriptId}`)
      .send({
        recommendation: "REJECT",
        rationale: "This second recommendation must not be accepted.",
      })
      .expect(404);

    const finalDecisionResponse = await api(editorInChief.token)
      .post("/api/decisions")
      .send({
        manuscriptId,
        versionId,
        decisionType: "ACCEPT",
        decisionLetter:
          "The manuscript is accepted for publication following peer review and editorial evaluation.",
        includedReviewerComments: [],
      })
      .expect(201);

    const finalDecisionId = finalDecisionResponse.body.id as string;

    const decidedManuscript = await prisma.manuscript.findUniqueOrThrow({
      where: { id: manuscriptId },
      select: {
        status: true,
        latestDecisionId: true,
        decisionDate: true,
      },
    });

    expect(decidedManuscript.status).toBe("ACCEPTED");
    expect(decidedManuscript.latestDecisionId).toBe(finalDecisionId);
    expect(decidedManuscript.decisionDate).not.toBeNull();

    const finalDecision = await prisma.editorialDecision.findUniqueOrThrow({
      where: { id: finalDecisionId },
    });

    expect(finalDecision.manuscriptId).toBe(manuscriptId);
    expect(finalDecision.versionId).toBe(versionId);
    expect(finalDecision.decisionType).toBe("ACCEPT");
    expect(finalDecision.decisionMakerId).toBe(editorInChief.userId);
    expect(finalDecision.editorInChiefApprovalId).toBe(editorInChief.userId);
    expect(finalDecision.handlingEditorRecommendation).toBe("ACCEPT");

    const production = await login("production.editor@example.org");
    await api(author.token)
      .post(`/api/production/manuscript/${manuscriptId}/start`)
      .send({})
      .expect(403);
    const started = await api(production.token)
      .post(`/api/production/manuscript/${manuscriptId}/start`)
      .send({})
      .expect(201);
    expect(started.body.acceptedSourceFileId).toBe(originalAnonymousFile.id);
    await api(manager.token)
      .post(`/api/production/manuscript/${manuscriptId}/publish`)
      .send({})
      .expect(404);
    await api(production.token)
      .post(
        `/api/production/manuscript/${manuscriptId}/generate-working-document`,
      )
      .send({})
      .expect((response) => {
        if (response.status !== 201)
          throw new Error(JSON.stringify(response.body));
      })
      .expect(201);
    for (const stage of ["copyedited", "typeset", "proofread"] as const) {
      await productionUpload(
        production.token,
        manuscriptId!,
        stage,
        sourceDocx,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
    }
    const proof = await productionUpload(
      production.token,
      manuscriptId!,
      "proof",
      Buffer.from("%PDF-1.4\n% Isolated audit proof\n%%EOF"),
      "application/pdf",
    );
    await api(production.token)
      .post(`/api/production/manuscript/${manuscriptId}/send-proofs`)
      .send({})
      .expect(201);
    await api(production.token)
      .post(
        `/api/production/manuscript/${manuscriptId}/mark-ready-for-publication`,
      )
      .send({})
      .expect(404);
    await api(author.token)
      .post(`/api/production/manuscript/${manuscriptId}/author-proof-response`)
      .send({ response: "APPROVE" })
      .expect(201);
    await api(production.token)
      .post(
        `/api/production/manuscript/${manuscriptId}/mark-ready-for-publication`,
      )
      .send({})
      .expect(201);
    const ready = await prisma.productionRecord.findUniqueOrThrow({
      where: { manuscriptId: manuscriptId! },
    });
    expect(ready.finalApprovedProofFileId).toBe(proof.id);
    await api(manager.token)
      .put(`/api/production/manuscript/${manuscriptId}/publication-metadata`)
      .send({
        pageRange: "1-9",
        publicUrl: "https://example.org/isolated-audit-publication",
      })
      .expect(200);
    const published = await api(manager.token)
      .post(`/api/production/manuscript/${manuscriptId}/publish`)
      .send({})
      .expect(201);
    expect(published.body).toBeDefined();
    expect(
      (
        await prisma.manuscript.findUniqueOrThrow({
          where: { id: manuscriptId! },
        })
      ).status,
    ).toBe("PUBLISHED");
    expect(
      await prisma.publishedArticle.count({
        where: { manuscriptId: manuscriptId! },
      }),
    ).toBe(1);
    expect(
      await prisma.integrationTask.count({
        where: { manuscriptId: manuscriptId!, provider: "CROSSREF" },
      }),
    ).toBe(1);
    await api(manager.token)
      .put(`/api/production/manuscript/${manuscriptId}/publication-metadata`)
      .send({ pageRange: "10-19" })
      .expect(200);
    expect(
      await prisma.integrationTask.count({
        where: { manuscriptId: manuscriptId!, provider: "CROSSREF" },
      }),
    ).toBe(2);
    await api(manager.token)
      .put(`/api/production/manuscript/${manuscriptId}/publication-metadata`)
      .send({ pageRange: "10-19" })
      .expect(200);
    expect(
      await prisma.integrationTask.count({
        where: { manuscriptId: manuscriptId!, provider: "CROSSREF" },
      }),
    ).toBe(2);
    await api(manager.token)
      .post(`/api/production/manuscript/${manuscriptId}/publish`)
      .send({})
      .expect(404);
    expect(
      await prisma.publishedArticle.count({
        where: { manuscriptId: manuscriptId! },
      }),
    ).toBe(1);

    expect(
      await prisma.auditLog.count({ where: { manuscriptId } }),
    ).toBeGreaterThan(10);
    expect(
      await prisma.communicationLog.count({ where: { manuscriptId } }),
    ).toBeGreaterThan(5);
  }, 120_000);

  it("publishes a scheduled issue once without publishing a draft assigned to it", async () => {
    const journal = await prisma.journal.findUniqueOrThrow({
      where: { shortName: "JEA" },
      include: { articleTypes: { take: 1 } },
    });
    const volume = await prisma.volume.create({
      data: {
        journalId: journal.id,
        number: `audit-${Date.now()}`,
        year: 2026,
      },
    });
    const issue = await prisma.issue.create({
      data: { volumeId: volume.id, number: "1", status: "DRAFT" },
    });
    const author = await login("author@example.org");
    const admin = await login("admin@example.org");
    const draft = await api(author.token)
      .post("/api/manuscripts")
      .send({
        journalId: journal.id,
        articleTypeId: journal.articleTypes[0].id,
        title: "Unapproved draft must not publish with an issue",
      })
      .expect(201);
    try {
      await prisma.productionRecord.create({
        data: {
          manuscriptId: draft.body.id,
          issueId: issue.id,
          volumeId: volume.id,
          status: "COPYEDITING",
        },
      });
      const scheduledAt = new Date(Date.now() + 2000).toISOString();
      await api(admin.token)
        .post(
          `/api/journals/admin/${journal.id}/volumes/${volume.id}/issues/${issue.id}/schedule`,
        )
        .send({ scheduledAt })
        .expect(201);
      for (let attempt = 0; attempt < 40; attempt++) {
        if (
          (await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } }))
            .status === "PUBLISHED"
        )
          break;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(
        (await prisma.issue.findUniqueOrThrow({ where: { id: issue.id } }))
          .status,
      ).toBe("PUBLISHED");
      await app.get(IssuePublicationProcessor).process({
        name: "publish-issue",
        data: { issueId: issue.id, scheduledAt },
      } as never);
      expect(
        await prisma.auditLog.count({
          where: {
            entityId: issue.id,
            action: "journal.issue.publish.scheduled",
          },
        }),
      ).toBe(1);
      expect(
        (
          await prisma.manuscript.findUniqueOrThrow({
            where: { id: draft.body.id },
          })
        ).status,
      ).toBe("DRAFT");
      expect(
        await prisma.publishedArticle.count({
          where: { manuscriptId: draft.body.id },
        }),
      ).toBe(0);
      expect(
        await prisma.integrationTask.count({
          where: { manuscriptId: draft.body.id },
        }),
      ).toBe(0);
    } finally {
      await prisma.manuscript.update({
        where: { id: draft.body.id },
        data: { currentVersionId: null, correspondingAuthorId: null },
      });
      await prisma.manuscript.delete({ where: { id: draft.body.id } });
      await prisma.issue.delete({ where: { id: issue.id } });
      await prisma.volume.delete({ where: { id: volume.id } });
    }
  }, 30000);

  async function minimalDocx() {
    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    );
    zip.file(
      "_rels/.rels",
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
    zip.file(
      "word/document.xml",
      '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Introduction</w:t></w:r></w:p><w:p><w:r><w:t>Anonymous isolated audit manuscript</w:t></w:r></w:p><w:p><w:r><w:t>References</w:t></w:r></w:p><w:p><w:r><w:t>Audit reference.</w:t></w:r></w:p><w:sectPr/></w:body></w:document>',
    );
    return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  }

  async function productionUpload(
    token: string,
    id: string,
    stage: string,
    body: Buffer,
    mimeType: string,
  ) {
    const checksum = createHash("sha256").update(body).digest("hex");
    const upload = await api(token)
      .post(`/api/files/production/manuscript/${id}/initiate-${stage}-upload`)
      .send({
        filename: `audit-${stage}.${stage === "proof" ? "pdf" : "docx"}`,
        mimeType,
        sizeBytes: body.length,
        checksum,
      })
      .expect(201);
    expect(
      (
        await fetch(upload.body.uploadUrl, {
          method: "PUT",
          headers: upload.body.headers,
          body: new Uint8Array(body),
        })
      ).ok,
    ).toBe(true);
    return (
      await api(token)
        .post(
          `/api/files/production/${upload.body.file.id}/finalize-${stage}-upload`,
        )
        .send({ checksum })
        .expect(201)
    ).body;
  }

  async function authorUpload(
    token: string,
    id: string,
    versionId: string,
    category: string,
    filename: string,
    body: Buffer,
  ) {
    const checksum = createHash("sha256").update(body).digest("hex");
    const upload = await api(token)
      .post(`/api/files/manuscript/${id}/initiate-upload`)
      .send({
        versionId,
        filename,
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        sizeBytes: body.length,
        category,
        checksum,
      })
      .expect(201);
    expect(
      (
        await fetch(upload.body.uploadUrl, {
          method: "PUT",
          headers: upload.body.headers,
          body: new Uint8Array(body),
        })
      ).ok,
    ).toBe(true);
    return (
      await api(token)
        .post(`/api/files/${upload.body.file.id}/finalize-upload`)
        .send({ checksum, metadataSanitizationConfirmed: true })
        .expect(201)
    ).body;
  }

  function api(token: string) {
    return {
      get: (path: string) =>
        request(app.getHttpServer())
          .get(path)
          .set("Authorization", `Bearer ${token}`),
      post: (path: string) =>
        request(app.getHttpServer())
          .post(path)
          .set("Authorization", `Bearer ${token}`),
      patch: (path: string) =>
        request(app.getHttpServer())
          .patch(path)
          .set("Authorization", `Bearer ${token}`),
      put: (path: string) =>
        request(app.getHttpServer())
          .put(path)
          .set("Authorization", `Bearer ${token}`),
    };
  }

  async function login(email: string) {
    const response = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password })
      .expect(201);
    return {
      token: response.body.accessToken as string,
      userId: response.body.user.id as string,
    };
  }

  async function createReviewer(prefix: string, journalId: string) {
    const email = `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.org`;
    const reviewerRole = await prisma.role.findUniqueOrThrow({
      where: { key: "REVIEWER" },
    });
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hash(
          `${password}${process.env.PASSWORD_PEPPER ?? ""}`,
        ),
        firstName: "Phase",
        lastName: "Reviewer",
        fullName: `Phase Reviewer ${temporaryUserIds.length + 1}`,
        institution: "Phase 2 Test Institute",
        country: "Kosovo",
        emailVerifiedAt: new Date(),
        roles: {
          create: {
            roleId: reviewerRole.id,
            journalId,
            active: true,
            primary: true,
          },
        },
      },
    });
    temporaryUserIds.push(user.id);
    const reviewer = await prisma.reviewer.create({
      data: {
        userId: user.id,
        name: user.fullName,
        email,
        institution: user.institution,
        country: user.country,
        expertise: ["peer review", "economics"],
      },
    });
    return { email, reviewerId: reviewer.id };
  }
});
