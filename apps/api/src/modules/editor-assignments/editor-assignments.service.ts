import { buildHandlingEditorReassignmentEmail } from "../communications/handling-editor-reassignment-email";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ROLE_KEYS } from "@jms/shared";
import type { RequestUser } from "../../common/current-user.decorator";
import { isPrismaErrorCode } from "../../common/prisma-errors";
import { PrismaService } from "../../prisma/prisma.service";
import { ManuscriptTransitionService } from "../workflow/manuscript-transition.service";
import { WorkflowEventsService } from "../workflow/workflow-events.service";
import type { AssignHandlingEditorDto } from "./dto";

const assignmentRoles = [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief];
const replaceableStatuses = [
  "EDITOR_ASSIGNED",
  "REVIEWER_SELECTION",
  "REVIEWERS_INVITED",
  "UNDER_REVIEW",
] as const;

@Injectable()
export class EditorAssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transitions: ManuscriptTransitionService,
    private readonly events: WorkflowEventsService,
  ) {}

  async eligible(journalId: string, user: RequestUser) {
    this.assertAssignmentRole(user);
    this.assertJournalScope(journalId, user);
    return this.prisma.user.findMany({
      where: {
        active: true,
        deletedAt: null,
        roles: {
          some: {
            active: true,
            role: { key: ROLE_KEYS.handlingEditor, active: true },
            OR: [{ journalId }, { journalId: null }],
          },
        },
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        institution: true,
        expertise: true,
        _count: {
          select: {
            editorAssignments: { where: { active: true } },
          },
        },
      },
      orderBy: { fullName: "asc" },
    });
  }

  async history(manuscriptId: string, user: RequestUser) {
    const manuscript = await this.assertManuscriptScope(manuscriptId, user);
    if (
      user.activeRoleKey === ROLE_KEYS.handlingEditor &&
      manuscript.handlingEditorId !== user.sub
    ) {
      throw new NotFoundException("Manuscript not found");
    }
    return this.prisma.editorAssignment.findMany({
      where: { manuscriptId, assignmentRole: "HANDLING_EDITOR" },
      select: {
        id: true,
        editorId: true,
        assignmentRole: true,
        assignedById: true,
        assignedAt: true,
        endedAt: true,
        active: true,
        notes: true,
        editor: {
          select: { id: true, fullName: true, email: true, institution: true },
        },
      },
      orderBy: { assignedAt: "desc" },
    });
  }

  async assign(
    manuscriptId: string,
    dto: AssignHandlingEditorDto,
    user: RequestUser,
  ) {
    this.assertAssignmentRole(user);
    const result = await this.prisma
      .$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`handling-editor:${manuscriptId}`}))`;
        const manuscript = await tx.manuscript.findFirst({
          where: this.scopeWhere(manuscriptId, user),
          select: {
            id: true,
            manuscriptId: true,
            title: true,
            journal: {
              select: {
                name: true,
                shortName: true,
              },
            },
            journalId: true,
            status: true,
            currentVersionId: true,
            handlingEditorId: true,
          },
        });
        if (!manuscript) throw new NotFoundException("Manuscript not found");
        if (
          manuscript.status !== "AWAITING_EDITOR_ASSIGNMENT" &&
          !replaceableStatuses.includes(manuscript.status as never)
        ) {
          throw new ConflictException(
            `A Handling Editor cannot be assigned from ${manuscript.status}`,
          );
        }
        const editor = await tx.user.findFirst({
          where: {
            id: dto.handlingEditorId,
            active: true,
            deletedAt: null,
            roles: {
              some: {
                active: true,
                role: { key: ROLE_KEYS.handlingEditor, active: true },
                OR: [{ journalId: manuscript.journalId }, { journalId: null }],
              },
            },
          },
          select: { id: true, email: true, fullName: true },
        });
        if (!editor) {
          throw new BadRequestException(
            "The selected user is not an active Handling Editor for this journal",
          );
        }
        const current = await tx.editorAssignment.findFirst({
          where: {
            manuscriptId,
            assignmentRole: "HANDLING_EDITOR",
            active: true,
          },
        });
        if (current?.editorId === editor.id) {
          throw new ConflictException(
            "This Handling Editor is already assigned",
          );
        }
        const reason = dto.reason?.trim();
        if (current && !reason) {
          throw new BadRequestException(
            "A reason is required when replacing a Handling Editor",
          );
        }
        if (current) {
          await tx.editorAssignment.update({
            where: { id: current.id },
            data: { active: false, endedAt: new Date(), notes: reason },
          });
        }
        const assignment = await tx.editorAssignment.create({
          data: {
            manuscriptId,
            editorId: editor.id,
            assignmentRole: "HANDLING_EDITOR",
            assignedById: user.sub,
            notes: reason,
          },
        });
        await tx.manuscript.update({
          where: { id: manuscriptId },
          data: { handlingEditorId: editor.id, updatedById: user.sub },
        });
        if (current) {
          await tx.reviewerAssignment.updateMany({
            where: {
              manuscriptId,
              active: true,
              handlingEditorId: current.editorId,
            },
            data: { handlingEditorId: editor.id },
          });
        }

        const recipient = {
          userId: editor.id,
          email: editor.email,
          recipientType: "Handling Editor",
        };
        let recordedEmails;
        if (manuscript.status === "AWAITING_EDITOR_ASSIGNMENT") {
          const transitioned = await this.transitions.apply(tx, {
            manuscriptId,
            action: "ASSIGN_HANDLING_EDITOR",
            actor: user,
            reason: reason || `Assigned to ${editor.fullName}.`,
            title: `Handling Editor assignment - ${manuscript.manuscriptId}`,
            recipients: [recipient],
            metadata: { assignmentId: assignment.id, editorId: editor.id },
          });
          recordedEmails = transitioned.recordedEmails;
        } else {
          recordedEmails = await this.events.record(tx, {
            actor: user,
            action: "workflow.replace_handling_editor",
            entityType: "EditorAssignment",
            entityId: assignment.id,
            manuscriptId,
            versionId: manuscript.currentVersionId,
            previousValues: { editorId: current?.editorId },
            newValues: { editorId: editor.id },
            ...buildHandlingEditorReassignmentEmail({
              journal: manuscript.journal,
              recipientName: editor.fullName,
              manuscriptReference: manuscript.manuscriptId ?? manuscript.id,
              manuscriptTitle: manuscript.title,
              reason,
            }),
            recipients: [recipient],
          });
        }
        return { assignment, recordedEmails };
      })
      .catch((error) => {
        if (isPrismaErrorCode(error, "P2002")) {
          throw new ConflictException(
            "The manuscript already has an active Handling Editor",
          );
        }
        throw error;
      });
    await this.events.dispatch(result.recordedEmails);
    return result.assignment;
  }

  private assertAssignmentRole(user: RequestUser) {
    if (!assignmentRoles.includes(user.activeRoleKey as never)) {
      throw new ForbiddenException(
        "Only an active Editor-in-Chief or Managing Editor workspace can assign Handling Editors",
      );
    }
  }

  private assertJournalScope(journalId: string, user: RequestUser) {
    if (user.journalIds.length && !user.journalIds.includes(journalId)) {
      throw new NotFoundException("Journal not found");
    }
  }

  private async assertManuscriptScope(manuscriptId: string, user: RequestUser) {
    const manuscript = await this.prisma.manuscript.findFirst({
      where: this.scopeWhere(manuscriptId, user),
      select: { id: true, handlingEditorId: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
    return manuscript;
  }

  private scopeWhere(manuscriptId: string, user: RequestUser) {
    return {
      id: manuscriptId,
      deletedAt: null,
      journalId: user.journalIds.length ? { in: user.journalIds } : undefined,
    };
  }
}
