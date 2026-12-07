import { buildFinalDecisionEmail } from "../communications/final-decision-email";
import { buildRevisionRequestedEmail } from "../communications/revision-requested-email";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@jms/database";
import { PERMISSIONS, ROLE_KEYS, type WorkflowAction } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { CommunicationsService } from "../communications/communications.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";
import { CreateDecisionDto, PreviewDecisionLetterDto } from "./dto";

const finalDecisionActions: Partial<Record<string, WorkflowAction>> = {
  ACCEPT: "ACCEPT_MANUSCRIPT",
  MINOR_REVISION: "REQUEST_MINOR_REVISION",
  MAJOR_REVISION: "REQUEST_MAJOR_REVISION",
  REJECT: "REJECT_MANUSCRIPT",
};

const evaluationCriteria = [
  "Fit with the journal's scope",
  "Originality and significance",
  "Clarity of research objectives",
  "Theoretical or conceptual foundation",
  "Quality, relevance, and currency of the literature review",
  "Appropriateness and transparency of the research design",
  "Data quality and variable construction",
  "Validity, appropriateness, and transparency of methods and statistical analysis",
  "Robustness and reproducibility",
  "Presentation and interpretation of results",
  "Discussion and connection to prior literature",
  "Conclusions and implications",
  "Ethical compliance, research integrity, and transparency",
  "Quality of tables, figures, and equations",
  "Language, structure, and readability",
  "Accuracy and consistency of references",
  "Use and disclosure of artificial intelligence",
] as const;

const assessmentGroups = {
  originalityAssessment: [0, 1, 2],
  literatureReviewAssessment: [3, 4],
  methodologyAssessment: [5, 6, 7, 8],
  clarityStructureAssessment: [9, 13, 14, 15],
  academicContributionAssessment: [10, 11],
  ethicsConcerns: [12, 16],
} as const;

const ratingLabels: Record<string, string> = {
  EXCELLENT: "Excellent",
  GOOD: "Good",
  ADEQUATE: "Adequate",
  WEAK: "Weak",
  NA: "N/A",
};

type AuthorVisibleReviewReport = {
  overallAssessment: string | null;
  originalityAssessment: string | null;
  methodologyAssessment: string | null;
  literatureReviewAssessment: string | null;
  clarityStructureAssessment: string | null;
  academicContributionAssessment: string | null;
  ethicsConcerns: string | null;
  commentsToAuthors: string;
  submittedAt: Date | null;
};

type ParsedCriterion = {
  rating: string;
  comment: string;
};

function buildAuthorReviewerComments(reports: AuthorVisibleReviewReport[]) {
  return reports.map((report, reviewerIndex) => {
    const criteria = parseStructuredCriteria(report);
    const comments = splitAuthorVisibleComments(report.commentsToAuthors);

    const criterionLines = evaluationCriteria.map((criterion, index) => {
      const item = criteria[index];
      const rating = item?.rating
        ? (ratingLabels[item.rating] ?? item.rating)
        : "Not recorded";
      const comment = item?.comment?.trim();

      return [
        `${index + 1}. ${criterion}: ${rating}`,
        ...(comment ? [`   Comment: ${comment}`] : []),
      ].join("\n");
    });

    return [
      `Reviewer ${reviewerIndex + 1} - Evaluation Summary`,
      "",
      ...criterionLines,
      "",
      "Overall Assessment",
      report.overallAssessment?.trim() || "No overall assessment provided.",
      ...(comments.major ? ["", "Major Comments", comments.major] : []),
      ...(comments.minor ? ["", "Minor Comments", comments.minor] : []),
    ].join("\n");
  });
}

function parseStructuredCriteria(report: AuthorVisibleReviewReport) {
  const criteria: Array<ParsedCriterion | undefined> = new Array(
    evaluationCriteria.length,
  );

  for (const [field, indexes] of Object.entries(assessmentGroups) as Array<
    [keyof typeof assessmentGroups, readonly number[]]
  >) {
    const raw = report[field];
    if (!raw || typeof raw !== "string") continue;

    try {
      const parsed = JSON.parse(raw) as Array<{
        index: number;
        rating?: string;
        comment?: string;
      }>;

      for (const item of parsed) {
        if (!indexes.includes(item.index)) continue;
        if (!evaluationCriteria[item.index]) continue;

        criteria[item.index] = {
          rating: item.rating ?? "",
          comment: item.comment ?? "",
        };
      }
    } catch {
      // Legacy free-text assessments cannot be safely mapped to the structured matrix.
    }
  }

  return criteria;
}

function splitAuthorVisibleComments(value: string) {
  const majorMatch = value.match(
    /\[MAJOR COMMENTS\]\n([\s\S]*?)(?=\n\n\[MINOR COMMENTS\]|$)/,
  );
  const minorMatch = value.match(
    /\[MINOR COMMENTS\]\n([\s\S]*?)(?=\n\n\[RECOMMENDATION RATIONALE\]|$)/,
  );

  return {
    major:
      majorMatch?.[1]?.trim() ?? (value && !majorMatch ? value.trim() : ""),
    minor: minorMatch?.[1]?.trim() ?? "",
  };
}

type DecisionLetterTemplateContext = {
  authorNames: string[];
  manuscriptTitle: string;
  manuscriptId: string;
  decisionType: "REJECT" | "MAJOR_REVISION" | "MINOR_REVISION" | "ACCEPT";
  journalName: string;
  journalShortName: string;
  publisher: string | null;
  managingEditorName: string;
  managingEditorAcademicTitle: string | null;
};

function decisionJournalDisplayName(name: string, shortName: string) {
  const normalizedShortName = shortName.trim();

  if (
    !normalizedShortName ||
    name.toLowerCase().includes(`(${normalizedShortName.toLowerCase()})`)
  ) {
    return name.trim();
  }

  return `${name.trim()} (${normalizedShortName})`;
}

function buildDecisionLetterTemplate(context: DecisionLetterTemplateContext) {
  const journalName = decisionJournalDisplayName(
    context.journalName,
    context.journalShortName,
  );

  const authors =
    context.authorNames.length > 0
      ? context.authorNames.join(", ")
      : "Author(s)";

  const managingEditor = [
    context.managingEditorAcademicTitle?.trim(),
    context.managingEditorName.trim(),
  ]
    .filter(Boolean)
    .join(" ");

  const opening = [
    `Dear ${authors},`,
    "",
    `Thank you for submitting your manuscript, "${context.manuscriptTitle}" (${context.manuscriptId}), to ${journalName}.`,
    "",
  ];

  let decisionBody: string[];

  switch (context.decisionType) {
    case "ACCEPT":
      decisionBody = [
        "We are pleased to inform you that your manuscript has been accepted for publication.",
        "",
        "The editorial and peer-review process has now been completed successfully. Your manuscript will proceed to the production stage, including copyediting, typesetting, author proof review, and final publication.",
        "",
        "You will be notified through the system when further action or approval is required from you.",
        "",
        `Thank you for choosing ${journalName} for the publication of your work.`,
      ];
      break;

    case "MINOR_REVISION":
      decisionBody = [
        "Following the editorial assessment and peer-review process, the decision on your manuscript is Minor Revision.",
        "",
        "Please review the reviewer comments available in the manuscript system and revise your manuscript accordingly. We also ask you to provide a response explaining how the reviewer comments have been addressed.",
        "",
        "Please submit the revised manuscript within the deadline indicated in the system.",
      ];
      break;

    case "MAJOR_REVISION":
      decisionBody = [
        "Following the editorial assessment and peer-review process, the decision on your manuscript is Major Revision.",
        "",
        "Please carefully review the reviewer comments available in the manuscript system and revise the manuscript accordingly. A detailed point-by-point response explaining how each relevant comment has been addressed should accompany the revised submission.",
        "",
        "Please note that submission of a revised manuscript does not constitute a guarantee of acceptance. The revised manuscript may be subject to further peer review.",
        "",
        "Please submit the revised manuscript within the deadline indicated in the system.",
      ];
      break;

    case "REJECT":
      decisionBody = [
        "Following careful editorial consideration and the peer-review process, we regret to inform you that the decision on your manuscript is Reject.",
        "",
        "The reviewer comments and evaluations related to this decision are available in the manuscript system and may provide useful guidance for the further development of your work.",
        "",
        `We appreciate the opportunity to consider your manuscript and thank you for your interest in ${journalName}.`,
      ];
      break;
  }

  return [
    ...opening,
    ...decisionBody,
    "",
    "Kind regards,",
    managingEditor,
    "Managing Editor",
    journalName,
    ...(context.publisher?.trim() ? [context.publisher.trim()] : []),
  ].join("\n");
}

@Injectable()
export class DecisionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly communications: CommunicationsService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
  ) {}

  async previewLetter(dto: PreviewDecisionLetterDto, user: RequestUser) {
    const manuscript = await this.prisma.manuscript.findUnique({
      where: {
        id: dto.manuscriptId,
      },
      include: {
        authors: {
          include: {
            author: true,
          },
          orderBy: {
            authorOrder: "asc",
          },
        },
        journal: true,
      },
    });

    if (!manuscript) {
      throw new NotFoundException("Manuscript not found");
    }

    const globalAdministrator = user.roleKeys.includes("SYSTEM_ADMINISTRATOR");

    const journalAllowed =
      globalAdministrator ||
      !user.journalIds.length ||
      user.journalIds.includes(manuscript.journalId);

    if (!journalAllowed) {
      throw new NotFoundException("Manuscript not found");
    }

    const managingEditorAssignment = await this.prisma.userRole.findFirst({
      where: {
        journalId: manuscript.journalId,
        active: true,
        role: {
          key: ROLE_KEYS.managingEditor,
          active: true,
        },
        user: {
          active: true,
          deletedAt: null,
        },
      },
      include: {
        user: {
          select: {
            fullName: true,
            academicTitle: true,
          },
        },
      },
      orderBy: [
        {
          primary: "desc",
        },
        {
          createdAt: "desc",
        },
      ],
    });

    if (!managingEditorAssignment) {
      throw new BadRequestException(
        "No active Managing Editor is assigned to this journal",
      );
    }

    if (!manuscript.manuscriptId) {
      throw new BadRequestException(
        "The manuscript does not have an assigned manuscript ID",
      );
    }

    const decisionLetter = buildDecisionLetterTemplate({
      authorNames: manuscript.authors.map((entry) => entry.author.fullName),
      manuscriptTitle: manuscript.title,
      manuscriptId: manuscript.manuscriptId,
      decisionType: dto.decisionType,
      journalName: manuscript.journal.name,
      journalShortName: manuscript.journal.shortName,
      publisher: manuscript.journal.publisher,
      managingEditorName: managingEditorAssignment.user.fullName,
      managingEditorAcademicTitle: managingEditorAssignment.user.academicTitle,
    });

    return {
      decisionLetter,
    };
  }
  async create(dto: CreateDecisionDto, user: RequestUser) {
    const action = finalDecisionActions[dto.decisionType];

    if (["MINOR_REVISION", "MAJOR_REVISION"].includes(dto.decisionType)) {
      if (!dto.revisionDueAt) {
        throw new BadRequestException(
          "A revision due date is required for revision decisions",
        );
      }

      const revisionDueAt = new Date(dto.revisionDueAt);

      if (
        Number.isNaN(revisionDueAt.getTime()) ||
        revisionDueAt <= new Date()
      ) {
        throw new BadRequestException(
          "The revision due date must be in the future",
        );
      }
    }

    if (!action) {
      throw new BadRequestException(
        "This endpoint only accepts ACCEPT, MINOR_REVISION, MAJOR_REVISION, or REJECT as final peer-review decisions",
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const manuscript = await tx.manuscript.findUniqueOrThrow({
        where: { id: dto.manuscriptId },
        include: {
          authors: {
            include: { author: true },
            orderBy: { authorOrder: "asc" },
          },
          journal: true,
          versions: {
            where: { id: dto.versionId },
            select: {
              id: true,
              versionId: true,
              versionNumber: true,
              status: true,
              submittedAt: true,
              lockedAt: true,
              files: {
                where: {
                  active: true,
                  deletedAt: null,
                  processingStatus: { not: "PENDING_UPLOAD" },
                },
                select: {
                  id: true,
                  originalFilename: true,
                  mimeType: true,
                  sizeBytes: true,
                  checksum: true,
                  category: true,
                  visibility: true,
                  storagePath: true,
                  processingStatus: true,
                  uploadedAt: true,
                },
              },
              versionFiles: {
                where: {
                  manuscriptFile: {
                    active: true,
                    deletedAt: null,
                    processingStatus: { not: "PENDING_UPLOAD" },
                  },
                },
                select: {
                  inherited: true,
                  manuscriptFile: {
                    select: {
                      id: true,
                      originalFilename: true,
                      mimeType: true,
                      sizeBytes: true,
                      checksum: true,
                      category: true,
                      visibility: true,
                      storagePath: true,
                      processingStatus: true,
                      uploadedAt: true,
                    },
                  },
                },
              },
            },
          },
          editorAssignments: {
            where: {
              editorId: user.sub,
              active: true,
            },
            select: {
              id: true,
              assignmentRole: true,
            },
          },
        },
      });

      const globalAdministrator = user.roleKeys.includes(
        "SYSTEM_ADMINISTRATOR",
      );

      const journalAllowed =
        globalAdministrator ||
        !user.journalIds.length ||
        user.journalIds.includes(manuscript.journalId);

      if (!journalAllowed) {
        throw new NotFoundException("Manuscript not found");
      }

      if (!manuscript.versions.length) {
        throw new BadRequestException("Version does not belong to manuscript");
      }

      if (manuscript.currentVersionId !== dto.versionId) {
        throw new BadRequestException(
          "A final editorial decision must apply to the current manuscript version",
        );
      }

      const canApproveJournalWide =
        user.permissions.includes(PERMISSIONS.decisionsApprove) &&
        user.permissions.includes(PERMISSIONS.manuscriptsReadAll);

      if (
        !globalAdministrator &&
        !canApproveJournalWide &&
        !manuscript.editorAssignments.length &&
        manuscript.handlingEditorId !== user.sub
      ) {
        throw new NotFoundException("Manuscript not found");
      }

      if (manuscript.status !== "AWAITING_EDITORIAL_DECISION") {
        throw new BadRequestException(
          "Manuscript is not awaiting a final editorial decision",
        );
      }

      const round = await tx.reviewRound.findFirst({
        where: {
          manuscriptId: manuscript.id,
          versionId: dto.versionId,
        },
        orderBy: {
          roundNumber: "desc",
        },
      });

      const preReviewAssignment = !round
        ? await tx.editorAssignment.findFirst({
            where: {
              manuscriptId: manuscript.id,
              assignmentRole: "HANDLING_EDITOR",
              active: true,
              initialEditorialRecommendation: "REJECT",
              initialEditorialRecommendedAt: {
                not: null,
              },
              initialEditorialResolvedAt: null,
            },
            orderBy: {
              assignedAt: "desc",
            },
          })
        : null;

      if (round) {
        if (round.status !== "REVIEWS_COMPLETED") {
          throw new BadRequestException(
            "The review round must be completed before a final editorial decision",
          );
        }

        if (
          !round.handlingEditorRecommendation ||
          !round.handlingEditorRationale ||
          !round.handlingEditorRecommendedById ||
          !round.handlingEditorRecommendedAt
        ) {
          throw new BadRequestException(
            "A Handling Editor recommendation is required before a final editorial decision",
          );
        }
      } else {
        if (dto.decisionType !== "REJECT") {
          throw new BadRequestException(
            "A completed peer-review round is required for ACCEPT, MINOR_REVISION, or MAJOR_REVISION",
          );
        }

        if (
          !preReviewAssignment ||
          !preReviewAssignment.initialEditorialRecommendation ||
          !preReviewAssignment.initialEditorialRationale ||
          !preReviewAssignment.initialEditorialRecommendedAt
        ) {
          throw new BadRequestException(
            "A Handling Editor pre-review rejection recommendation is required",
          );
        }
      }

      const finalReviewReports =
        round && "reviewReport" in tx
          ? await tx.reviewReport.findMany({
              where: {
                reviewRoundId: round.id,
                versionId: dto.versionId,
                draft: false,
                submittedAt: { not: null },
                lockedAt: { not: null },
              },
              select: {
                overallAssessment: true,
                originalityAssessment: true,
                methodologyAssessment: true,
                literatureReviewAssessment: true,
                clarityStructureAssessment: true,
                academicContributionAssessment: true,
                ethicsConcerns: true,
                commentsToAuthors: true,
                submittedAt: true,
              },
              orderBy: { submittedAt: "asc" },
            })
          : [];

      const authorReviewerComments = round
        ? buildAuthorReviewerComments(finalReviewReports)
        : [];
      const handlingEditorRecommendation = round
        ? round.handlingEditorRecommendation!
        : preReviewAssignment!.initialEditorialRecommendation!;

      const decisionVersion = manuscript.versions[0];

      if (!decisionVersion) {
        throw new BadRequestException("Decision version could not be loaded");
      }

      const linkedDecisionFiles = (decisionVersion.versionFiles ?? []).map(
        (link) => ({
          file: link.manuscriptFile,
          inherited: link.inherited,
        }),
      );

      const linkedFileIds = new Set(
        linkedDecisionFiles.map((entry) => entry.file.id),
      );

      const directDecisionFiles = (decisionVersion.files ?? [])
        .filter((file) => !linkedFileIds.has(file.id))
        .map((file) => ({
          file,
          inherited: false,
        }));

      const decisionFilePackage = [
        ...linkedDecisionFiles,
        ...directDecisionFiles,
      ].map(({ file, inherited }) => ({
        id: file.id,
        originalFilename: file.originalFilename,
        category: file.category,
        mimeType: file.mimeType,
        sizeBytes: file.sizeBytes.toString(),
        checksum: file.checksum,
        visibility: file.visibility,
        storagePath: file.storagePath,
        processingStatus: file.processingStatus,
        uploadedAt: file.uploadedAt.toISOString(),
        inherited,
      }));

      const decisionVersionSnapshot = {
        id: decisionVersion.id,
        versionId: decisionVersion.versionId,
        versionNumber: decisionVersion.versionNumber,
        status: decisionVersion.status,
        submittedAt: decisionVersion.submittedAt?.toISOString() ?? null,
        lockedAt: decisionVersion.lockedAt?.toISOString() ?? null,
      };

      const immutableSnapshot = round
        ? {
            decisionSource: "PEER_REVIEW",
            decisionType: dto.decisionType,
            decisionLetter: dto.decisionLetter,
            includedReviewerComments: authorReviewerComments,
            reviewRoundId: round.id,
            roundNumber: round.roundNumber,
            handlingEditorRecommendation: round.handlingEditorRecommendation,
            handlingEditorRationale: round.handlingEditorRationale,
            handlingEditorRecommendedById: round.handlingEditorRecommendedById,
            handlingEditorRecommendedAt:
              round.handlingEditorRecommendedAt!.toISOString(),
            approvedBy: user.email,
            approvedByRole: user.activeRoleKey,
            decisionVersion: decisionVersionSnapshot,
            decisionFilePackage,
            acceptedPackage:
              dto.decisionType === "ACCEPT"
                ? {
                    version: decisionVersionSnapshot,
                    files: decisionFilePackage,
                  }
                : null,
          }
        : {
            decisionSource: "PRE_REVIEW",
            decisionType: dto.decisionType,
            decisionLetter: dto.decisionLetter,
            includedReviewerComments: dto.includedReviewerComments,
            editorAssignmentId: preReviewAssignment!.id,
            handlingEditorRecommendation:
              preReviewAssignment!.initialEditorialRecommendation,
            handlingEditorRationale:
              preReviewAssignment!.initialEditorialRationale,
            handlingEditorRecommendedAt:
              preReviewAssignment!.initialEditorialRecommendedAt!.toISOString(),
            approvedBy: user.email,
            approvedByRole: user.activeRoleKey,
            decisionVersion: decisionVersionSnapshot,
            decisionFilePackage,
            acceptedPackage: null,
          };

      const decision = await tx.editorialDecision.create({
        data: {
          manuscriptId: manuscript.id,
          versionId: dto.versionId,
          decisionType: dto.decisionType,
          decisionMakerId: user.sub,
          handlingEditorRecommendation,
          editorInChiefApprovalId:
            user.activeRoleKey === "EDITOR_IN_CHIEF" ? user.sub : undefined,
          decisionLetter: dto.decisionLetter,
          includedReviewerComments: authorReviewerComments,
          revisionDueAt: dto.revisionDueAt
            ? new Date(dto.revisionDueAt)
            : undefined,
          immutableSnapshot,
          notes: dto.notes,
        },
      });
      const transitioned = await this.transitions.apply(tx, {
        manuscriptId: manuscript.id,
        action,
        actor: user,
        reason: `Final editorial decision by ${user.activeRoleKey}: ${dto.decisionType}.`,
        metadata: {
          editorialDecisionId: decision.id,
          decisionType: dto.decisionType,
          decisionSource: round ? "PEER_REVIEW" : "PRE_REVIEW",
          handlingEditorRecommendation,
        },
      });

      if (preReviewAssignment) {
        await tx.editorAssignment.update({
          where: {
            id: preReviewAssignment.id,
          },
          data: {
            initialEditorialResolvedAt: decision.decisionDate,
            initialEditorialResolvedById: user.sub,
            initialEditorialResolution: "REJECTED",
            initialEditorialResolutionRationale:
              dto.notes ?? dto.decisionLetter,
          },
        });
      }
      await tx.manuscript.update({
        where: {
          id: manuscript.id,
        },
        data: {
          latestDecisionId: decision.id,
          decisionDate: decision.decisionDate,
        },
      });

      if (["MAJOR_REVISION", "MINOR_REVISION"].includes(dto.decisionType)) {
        const previousRevision = await tx.revisionRequest.aggregate({
          where: {
            manuscriptId: manuscript.id,
          },
          _max: {
            versionNumber: true,
          },
        });

        const revisionNumber = (previousRevision._max.versionNumber ?? 0) + 1;

        await tx.revisionRequest.create({
          data: {
            manuscriptId: manuscript.id,
            versionId: dto.versionId,
            versionNumber: revisionNumber,
            revisionType:
              dto.decisionType === "MAJOR_REVISION"
                ? "Major Revision"
                : "Minor Revision",
            decisionDate: decision.decisionDate,
            revisionRequestedAt: new Date(),
            revisionDueAt: dto.revisionDueAt
              ? new Date(dto.revisionDueAt)
              : undefined,
            handlingEditorId: manuscript.handlingEditorId,
            decision: dto.decisionType,
            status: "Requested",
          },
        });
      }

      const corresponding = manuscript.authors.find(
        (author) => author.isCorresponding,
      );

      return {
        decision,
        recordedEmails: transitioned.recordedEmails,
        authorReviewerComments,
        communication: {
          manuscriptId: manuscript.id,
          versionId: dto.versionId,
          toEmail:
            corresponding?.author.email ?? manuscript.journal.contactEmail,
          ccEmails: manuscript.authors
            .filter((author) => !author.isCorresponding)
            .map((author) => author.author.email),
          recipientName: corresponding?.author.fullName,
          journal: {
            name: manuscript.journal.name,
            shortName: manuscript.journal.shortName,
          },
          manuscriptReference: manuscript.manuscriptId ?? manuscript.id,
          manuscriptTitle: manuscript.title,
          subject: `Final Decision - ${manuscript.manuscriptId}`,
        },
      };
    });

    await this.events.dispatch(result.recordedEmails);

    const decisionLabel = dto.decisionType
      .toLowerCase()
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
    const decisionEmailSections = [
      `Final Editorial Decision: ${decisionLabel}`,
      "",
      "Decision Letter",
      dto.decisionLetter.trim(),
      ...(dto.revisionDueAt
        ? [
            "",
            "Revision Due Date",
            new Date(dto.revisionDueAt).toISOString().slice(0, 10),
          ]
        : []),
      ...(["MAJOR_REVISION", "MINOR_REVISION"].includes(dto.decisionType)
        ? [
            "",
            "Revision Instructions",
            "Please review the reviewer comments available in the manuscript system and submit a revised manuscript together with a point-by-point response explaining how the relevant comments have been addressed. Where you respectfully disagree with a recommendation, provide a clear scholarly justification.",
          ]
        : []),
    ];

    const decisionEmailBody = decisionEmailSections.join("\n");
    const isRevisionDecision = ["MINOR_REVISION", "MAJOR_REVISION"].includes(
      dto.decisionType,
    );
    const renderedDecision = isRevisionDecision
      ? buildRevisionRequestedEmail({
          journal: result.communication.journal,
          recipientName: result.communication.recipientName,
          subject: result.communication.subject,
          manuscriptReference: result.communication.manuscriptReference,
          manuscriptTitle: result.communication.manuscriptTitle,
          revisionType:
            dto.decisionType === "MINOR_REVISION"
              ? "Minor revision"
              : "Major revision",
          dueDate: dto.revisionDueAt
            ? new Date(dto.revisionDueAt).toISOString().slice(0, 10)
            : undefined,
          decisionLetter: dto.decisionLetter.trim(),
        })
      : buildFinalDecisionEmail({
          journal: result.communication.journal,
          recipientName: result.communication.recipientName,
          subject: result.communication.subject,
          body: decisionEmailBody,
        });

    await this.communications.logSystemEmail({
      manuscriptId: result.communication.manuscriptId,
      versionId: result.communication.versionId,
      toEmail: result.communication.toEmail,
      ccEmails: result.communication.ccEmails,
      recipientType: "Authors",
      communicationType: "Final Decision",
      subject: result.communication.subject,
      relatedEditorialDecisionId: result.decision.id,
      plainTextBody: isRevisionDecision
        ? renderedDecision.text
        : decisionEmailBody,
      htmlBody: renderedDecision.html,
      notes: "Decision letter queued and immutable decision record saved.",
    });

    await this.audit.log({
      userId: user.sub,
      action: "decision.create",
      entityType: "EditorialDecision",
      entityId: result.decision.id,
      newValues: {
        decisionType: dto.decisionType,
      },
    });

    return result.decision;
  }

  list(user: RequestUser) {
    if (user.activeRoleKey === ROLE_KEYS.author) {
      return this.prisma.editorialDecision.findMany({
        where: {
          manuscript: {
            OR: [
              {
                createdById: user.sub,
              },
              {
                authors: {
                  some: {
                    author: {
                      userId: user.sub,
                    },
                  },
                },
              },
            ],
          },
        },
        select: {
          id: true,
          manuscriptId: true,
          versionId: true,
          decisionType: true,
          decisionDate: true,
          decisionLetter: true,
          includedReviewerComments: true,
          revisionDueAt: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              title: true,
              status: true,
            },
          },
        },
        orderBy: {
          decisionDate: "desc",
        },
      });
    }

    const canReadAll = user.permissions.includes(
      PERMISSIONS.manuscriptsReadAll,
    );

    if (!canReadAll) {
      const manuscriptAccess: Prisma.ManuscriptWhereInput[] = [];

      if (user.permissions.includes(PERMISSIONS.manuscriptsReadOwn)) {
        manuscriptAccess.push(
          {
            createdById: user.sub,
          },
          {
            authors: {
              some: {
                author: {
                  userId: user.sub,
                },
              },
            },
          },
        );
      }

      if (user.permissions.includes(PERMISSIONS.manuscriptsReadAssigned)) {
        manuscriptAccess.push(
          {
            handlingEditorId: user.sub,
          },
          {
            editorAssignments: {
              some: {
                editorId: user.sub,
                active: true,
              },
            },
          },
        );
      }

      return this.prisma.editorialDecision.findMany({
        where: {
          manuscript: {
            OR: manuscriptAccess.length
              ? manuscriptAccess
              : [
                  {
                    id: "00000000-0000-0000-0000-000000000000",
                  },
                ],
          },
        },
        select: {
          id: true,
          manuscriptId: true,
          versionId: true,
          decisionType: true,
          decisionDate: true,
          handlingEditorRecommendation: true,
          editorInChiefApprovalId: true,
          decisionLetter: true,
          includedReviewerComments: true,
          revisionDueAt: true,
          manuscript: {
            select: {
              id: true,
              manuscriptId: true,
              title: true,
              status: true,
            },
          },
        },
        orderBy: {
          decisionDate: "desc",
        },
      });
    }

    return this.prisma.editorialDecision.findMany({
      where:
        user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
        !user.journalIds.length
          ? {}
          : {
              manuscript: {
                journalId: {
                  in: user.journalIds,
                },
              },
            },
      include: {
        manuscript: true,
        version: true,
      },
      orderBy: {
        decisionDate: "desc",
      },
    });
  }
}
