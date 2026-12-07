import { PublicationIntegrationsService } from "../integrations/publication-integrations.service";
import { Optional } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { CommunicationsService } from "../communications/communications.service";
import { buildRoleChangedEmail } from "../communications/role-changed-email";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { IssueStatus, Prisma, ReviewModel } from "@prisma/client";
import { Queue } from "bullmq";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import {
  AssignJournalStaffDto,
  AssignManagingEditorDto,
  CreateIssueDto,
  CreateJournalDto,
  CreateVolumeDto,
  ScheduleIssuePublicationDto,
  UpdateIssueDto,
  UpdateJournalDto,
  UpdateVolumeDto,
} from "./dto";
import {
  ISSUE_PUBLICATION_JOB,
  ISSUE_PUBLICATION_QUEUE,
} from "./issue-publication.processor";

@Injectable()
export class JournalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @InjectQueue(ISSUE_PUBLICATION_QUEUE)
    private readonly issuePublicationQueue: Queue,
    private readonly communications: CommunicationsService,
    @Optional() private readonly integrations?: PublicationIntegrationsService,
  ) {}

  listPublic() {
    return this.prisma.journal.findMany({
      where: { deletedAt: null, active: true },
      include: {
        articleTypes: { where: { active: true }, orderBy: { name: "asc" } },
        reminderRules: true,
      },
      orderBy: { name: "asc" },
    });
  }

  listAdmin(user: RequestUser) {
    const hasGlobalAccess = user.permissions.includes(
      PERMISSIONS.journalsUpdate,
    );

    return this.prisma.journal.findMany({
      where: {
        deletedAt: null,
        ...(hasGlobalAccess
          ? {}
          : {
              id: {
                in: user.journalIds,
              },
            }),
      },
      orderBy: { name: "asc" },
      include: {
        _count: {
          select: {
            manuscripts: true,
            volumes: true,
          },
        },
      },
    });
  }

  async findAdmin(id: string, user: RequestUser) {
    this.assertJournalAdminAccess(id, user);

    const journal = await this.prisma.journal.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        settings: true,
        articleTypes: true,
        reminderRules: true,
        volumes: {
          orderBy: [{ year: "desc" }, { number: "desc" }],
          include: {
            issues: {
              orderBy: { number: "asc" },
            },
          },
        },
        _count: {
          select: {
            manuscripts: true,
            volumes: true,
          },
        },
      },
    });

    if (!journal) {
      throw new NotFoundException("Journal not found");
    }

    const reviewReminderRule = journal.reminderRules.find(
      (rule) =>
        rule.category === "REVIEW_DEADLINE" &&
        rule.relativeTo === "REVIEW_DUE_AT" &&
        rule.active,
    );

    const settingMap = new Map(
      journal.settings.map((setting) => [setting.key, setting.value]),
    );

    return {
      ...journal,
      reviewReminderDaysBeforeDue: Math.abs(
        reviewReminderRule?.offsetDays ?? -5,
      ),
      doiEnabled: this.booleanSetting(settingMap.get("doi.enabled"), false),
      doiPrefix: this.stringSetting(settingMap.get("doi.prefix")),
      doiSuffixPattern:
        this.stringSetting(settingMap.get("doi.suffixPattern")) ??
        "{JOURNAL}.{VOLUME2}.{ISSUE2}.{ARTICLE3}",
      crossrefDepositorName: this.stringSetting(
        settingMap.get("crossref.depositorName"),
      ),
      crossrefDepositorEmail: this.stringSetting(
        settingMap.get("crossref.depositorEmail"),
      ),
      crossrefDepositEnabled: this.booleanSetting(
        settingMap.get("crossref.depositEnabled"),
        false,
      ),
    };
  }

  async settings(id: string) {
    const journal = await this.prisma.journal.findFirst({
      where: {
        id,
        deletedAt: null,
      },
      include: {
        settings: true,
        articleTypes: true,
        emailTemplates: true,
        reminderRules: true,
      },
    });

    if (!journal) {
      throw new NotFoundException("Journal not found");
    }

    return journal;
  }

  async create(dto: CreateJournalDto, user: RequestUser) {
    try {
      const journal = await this.prisma.journal.create({
        data: this.createData(dto),
      });

      await this.audit.log({
        userId: user.sub,
        action: "journal.create",
        entityType: "Journal",
        entityId: journal.id,
        journalId: journal.id,
        activeRoleKey: user.activeRoleKey,
        newValues: this.snapshot(journal),
      });

      return journal;
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  async update(id: string, dto: UpdateJournalDto, user: RequestUser) {
    this.assertJournalAdminAccess(id, user);
    this.assertJournalSettingsPayload(dto, user);

    const current = await this.prisma.journal.findFirst({
      where: {
        id,
        deletedAt: null,
      },
    });

    if (!current) {
      throw new NotFoundException("Journal not found");
    }

    if (
      dto.doiCode !== undefined &&
      current.doiCode !== null &&
      dto.doiCode.trim().toLowerCase() !== current.doiCode
    ) {
      await this.assertDoiCodeCanChange(id);
    }

    try {
      const updated = await this.prisma.journal.update({
        where: { id },
        data: this.updateData(dto),
      });

      if (dto.reviewReminderDaysBeforeDue !== undefined) {
        await this.upsertReviewReminderRule(
          id,
          dto.reviewReminderDaysBeforeDue,
        );
      }

      await this.upsertDoiSettings(id, dto);

      await this.audit.log({
        userId: user.sub,
        action: "journal.update",
        entityType: "Journal",
        entityId: updated.id,
        journalId: updated.id,
        activeRoleKey: user.activeRoleKey,
        previousValues: this.snapshot(current),
        newValues: this.snapshot(updated),
      });

      return this.findAdmin(id, user);
    } catch (error) {
      this.rethrowUniqueConflict(error);
      throw error;
    }
  }

  async createVolume(
    journalId: string,
    dto: CreateVolumeDto,
    user: RequestUser,
  ) {
    this.assertJournalAdminAccess(journalId, user);
    await this.requireJournal(journalId);

    const number = dto.number.trim();

    const duplicate = await this.prisma.volume.findFirst({
      where: {
        journalId,
        number,
        year: dto.year,
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        `Volume ${number} for ${dto.year} already exists in this journal.`,
      );
    }

    const volume = await this.prisma.volume.create({
      data: {
        journalId,
        number,
        year: dto.year,
      },
    });

    await this.audit.log({
      userId: user.sub,
      action: "journal.volume.create",
      entityType: "Volume",
      entityId: volume.id,
      journalId,
      activeRoleKey: user.activeRoleKey,
      newValues: {
        number: volume.number,
        year: volume.year,
      },
    });

    return volume;
  }

  async updateVolume(
    journalId: string,
    volumeId: string,
    dto: UpdateVolumeDto,
    user: RequestUser,
  ) {
    this.assertJournalAdminAccess(journalId, user);
    await this.requireJournal(journalId);

    const current = await this.prisma.volume.findFirst({
      where: {
        id: volumeId,
        journalId,
      },
    });

    if (!current) {
      throw new NotFoundException("Volume not found");
    }

    const number =
      dto.number !== undefined ? dto.number.trim() : current.number;
    const year = dto.year !== undefined ? dto.year : current.year;

    const duplicate = await this.prisma.volume.findFirst({
      where: {
        journalId,
        number,
        year,
        id: { not: volumeId },
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        `Volume ${number} for ${year} already exists in this journal.`,
      );
    }

    const updated = await this.prisma.volume.update({
      where: { id: volumeId },
      data: {
        number,
        year,
      },
    });

    await this.audit.log({
      userId: user.sub,
      action: "journal.volume.update",
      entityType: "Volume",
      entityId: updated.id,
      journalId,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        number: current.number,
        year: current.year,
      },
      newValues: {
        number: updated.number,
        year: updated.year,
      },
    });

    return updated;
  }

  async createIssue(
    journalId: string,
    volumeId: string,
    dto: CreateIssueDto,
    user: RequestUser,
  ) {
    this.assertJournalAdminAccess(journalId, user);
    await this.requireJournal(journalId);

    const volume = await this.prisma.volume.findFirst({
      where: {
        id: volumeId,
        journalId,
      },
    });

    if (!volume) {
      throw new NotFoundException("Volume not found");
    }

    const number = dto.number.trim();
    const title = dto.title?.trim() || null;

    const duplicate = await this.prisma.issue.findFirst({
      where: {
        volumeId,
        number,
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        `Issue ${number} already exists in Volume ${volume.number}.`,
      );
    }

    const issue = await this.prisma.issue.create({
      data: {
        volumeId,
        number,
        title,
      },
    });

    await this.audit.log({
      userId: user.sub,
      action: "journal.issue.create",
      entityType: "Issue",
      entityId: issue.id,
      journalId,
      activeRoleKey: user.activeRoleKey,
      newValues: {
        volumeId: issue.volumeId,
        number: issue.number,
        title: issue.title,
      },
    });

    return issue;
  }

  async updateIssue(
    journalId: string,
    volumeId: string,
    issueId: string,
    dto: UpdateIssueDto,
    user: RequestUser,
  ) {
    this.assertJournalAdminAccess(journalId, user);
    await this.requireJournal(journalId);

    const volume = await this.prisma.volume.findFirst({
      where: {
        id: volumeId,
        journalId,
      },
    });

    if (!volume) {
      throw new NotFoundException("Volume not found");
    }

    const current = await this.prisma.issue.findFirst({
      where: {
        id: issueId,
        volumeId,
      },
    });

    if (!current) {
      throw new NotFoundException("Issue not found");
    }

    const number =
      dto.number !== undefined ? dto.number.trim() : current.number;

    const title =
      dto.title !== undefined ? dto.title.trim() || null : current.title;

    const duplicate = await this.prisma.issue.findFirst({
      where: {
        volumeId,
        number,
        id: { not: issueId },
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        `Issue ${number} already exists in Volume ${volume.number}.`,
      );
    }

    const updated = await this.prisma.issue.update({
      where: { id: issueId },
      data: {
        number,
        title,
      },
    });

    await this.audit.log({
      userId: user.sub,
      action: "journal.issue.update",
      entityType: "Issue",
      entityId: updated.id,
      journalId,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        volumeId: current.volumeId,
        number: current.number,
        title: current.title,
      },
      newValues: {
        volumeId: updated.volumeId,
        number: updated.number,
        title: updated.title,
      },
    });

    return updated;
  }
  async publishIssue(
    journalId: string,
    volumeId: string,
    issueId: string,
    user: RequestUser,
  ) {
    this.assertJournalAdminAccess(journalId, user);

    const current = await this.requireIssueInJournal(
      journalId,
      volumeId,
      issueId,
    );

    if (current.status === IssueStatus.PUBLISHED) {
      throw new ConflictException("Issue is already published");
    }

    const publishedAt = new Date();

    const publicationUpdate = {
      where: { id: issueId },
      data: {
        status: IssueStatus.PUBLISHED,
        scheduledAt: null,
        publishedAt,
      },
    } satisfies Prisma.IssueUpdateArgs;
    const updated = this.integrations
      ? await this.prisma.$transaction(
          async (tx) => {
            const published = await tx.issue.update(publicationUpdate);
            await this.integrations!.captureIssue(tx, issueId);
            return published;
          },
          { timeout: 60000, maxWait: 10000 },
        )
      : await this.prisma.issue.update(publicationUpdate);

    await this.removeIssuePublicationJob(issueId);

    await this.audit.log({
      userId: user.sub,
      action: "journal.issue.publish",
      entityType: "Issue",
      entityId: issueId,
      journalId,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        status: current.status,
        scheduledAt: current.scheduledAt?.toISOString() ?? null,
        publishedAt: current.publishedAt?.toISOString() ?? null,
      },
      newValues: {
        status: updated.status,
        scheduledAt: null,
        publishedAt: updated.publishedAt?.toISOString() ?? null,
      },
    });

    return updated;
  }

  async scheduleIssuePublication(
    journalId: string,
    volumeId: string,
    issueId: string,
    dto: ScheduleIssuePublicationDto,
    user: RequestUser,
  ) {
    this.assertJournalAdminAccess(journalId, user);

    const current = await this.requireIssueInJournal(
      journalId,
      volumeId,
      issueId,
    );

    if (current.status === IssueStatus.PUBLISHED) {
      throw new ConflictException("Published issues cannot be scheduled");
    }

    if (current.status === IssueStatus.SCHEDULED) {
      throw new ConflictException(
        "Issue is already scheduled; use reschedule instead",
      );
    }

    const scheduledAt = new Date(dto.scheduledAt);

    if (scheduledAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        "Scheduled publication time must be in the future",
      );
    }

    const updated = await this.prisma.issue.update({
      where: { id: issueId },
      data: {
        status: IssueStatus.SCHEDULED,
        scheduledAt,
        publishedAt: null,
      },
    });

    try {
      await this.enqueueIssuePublication(issueId, scheduledAt);
    } catch (error) {
      await this.prisma.issue.update({
        where: { id: issueId },
        data: {
          status: current.status,
          scheduledAt: current.scheduledAt,
          publishedAt: current.publishedAt,
        },
      });

      throw error;
    }

    await this.audit.log({
      userId: user.sub,
      action: "journal.issue.schedule",
      entityType: "Issue",
      entityId: issueId,
      journalId,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        status: current.status,
        scheduledAt: current.scheduledAt?.toISOString() ?? null,
      },
      newValues: {
        status: updated.status,
        scheduledAt: updated.scheduledAt?.toISOString() ?? null,
      },
    });

    return updated;
  }

  async rescheduleIssuePublication(
    journalId: string,
    volumeId: string,
    issueId: string,
    dto: ScheduleIssuePublicationDto,
    user: RequestUser,
  ) {
    this.assertJournalAdminAccess(journalId, user);

    const current = await this.requireIssueInJournal(
      journalId,
      volumeId,
      issueId,
    );

    if (current.status !== IssueStatus.SCHEDULED) {
      throw new ConflictException("Only scheduled issues can be rescheduled");
    }

    const scheduledAt = new Date(dto.scheduledAt);

    if (scheduledAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        "Scheduled publication time must be in the future",
      );
    }

    const updated = await this.prisma.issue.update({
      where: { id: issueId },
      data: { scheduledAt },
    });

    try {
      await this.enqueueIssuePublication(issueId, scheduledAt);
    } catch (error) {
      await this.prisma.issue.update({
        where: { id: issueId },
        data: { scheduledAt: current.scheduledAt },
      });

      if (current.scheduledAt) {
        try {
          await this.enqueueIssuePublication(issueId, current.scheduledAt);
        } catch {
          // Startup recovery will restore the job from the database.
        }
      }

      throw error;
    }

    await this.audit.log({
      userId: user.sub,
      action: "journal.issue.reschedule",
      entityType: "Issue",
      entityId: issueId,
      journalId,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        scheduledAt: current.scheduledAt?.toISOString() ?? null,
      },
      newValues: {
        scheduledAt: updated.scheduledAt?.toISOString() ?? null,
      },
    });

    return updated;
  }

  async cancelIssuePublicationSchedule(
    journalId: string,
    volumeId: string,
    issueId: string,
    user: RequestUser,
  ) {
    this.assertJournalAdminAccess(journalId, user);

    const current = await this.requireIssueInJournal(
      journalId,
      volumeId,
      issueId,
    );

    if (current.status !== IssueStatus.SCHEDULED) {
      throw new ConflictException(
        "Issue does not have an active publication schedule",
      );
    }

    const updated = await this.prisma.issue.update({
      where: { id: issueId },
      data: {
        status: IssueStatus.DRAFT,
        scheduledAt: null,
      },
    });

    await this.removeIssuePublicationJob(issueId);

    await this.audit.log({
      userId: user.sub,
      action: "journal.issue.schedule.cancel",
      entityType: "Issue",
      entityId: issueId,
      journalId,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        status: current.status,
        scheduledAt: current.scheduledAt?.toISOString() ?? null,
      },
      newValues: {
        status: updated.status,
        scheduledAt: null,
      },
    });

    return updated;
  }

  async activate(id: string, user: RequestUser) {
    const current = await this.requireJournal(id);

    if (current.active) {
      return current;
    }

    const updated = await this.prisma.journal.update({
      where: { id },
      data: { active: true },
    });

    await this.audit.log({
      userId: user.sub,
      action: "journal.activate",
      entityType: "Journal",
      entityId: updated.id,
      journalId: updated.id,
      activeRoleKey: user.activeRoleKey,
      previousValues: { active: false },
      newValues: { active: true },
    });

    return updated;
  }

  async deactivate(id: string, user: RequestUser) {
    const current = await this.requireJournal(id);

    if (!current.active) {
      return current;
    }

    const updated = await this.prisma.journal.update({
      where: { id },
      data: { active: false },
    });

    await this.audit.log({
      userId: user.sub,
      action: "journal.deactivate",
      entityType: "Journal",
      entityId: updated.id,
      journalId: updated.id,
      activeRoleKey: user.activeRoleKey,
      previousValues: { active: true },
      newValues: { active: false },
    });

    return updated;
  }

  async staff(id: string) {
    await this.requireJournal(id);

    return this.prisma.userRole.findMany({
      where: {
        journalId: id,
        active: true,
        role: {
          active: true,
          key: {
            in: [
              ROLE_KEYS.editorInChief,
              ROLE_KEYS.managingEditor,
              ROLE_KEYS.handlingEditor,
              ROLE_KEYS.productionEditor,
            ],
          },
        },
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            institution: true,
            active: true,
          },
        },
        role: {
          select: {
            id: true,
            key: true,
            name: true,
          },
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });
  }

  async assignManagingEditor(
    id: string,
    dto: AssignManagingEditorDto,
    user: RequestUser,
  ) {
    await this.requireJournal(id);

    const result = await this.prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findFirst({
        where: {
          id: dto.userId,
          active: true,
          deletedAt: null,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      });

      if (!targetUser) {
        throw new NotFoundException("Active user not found");
      }

      const role = await tx.role.findUnique({
        where: {
          key: ROLE_KEYS.managingEditor,
        },
        select: {
          id: true,
          key: true,
          name: true,
          active: true,
        },
      });

      if (!role || !role.active) {
        throw new NotFoundException("Managing Editor role not found");
      }

      const previousAssignments = await tx.userRole.findMany({
        where: {
          journalId: id,
          roleId: role.id,
          active: true,
        },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      });

      const existingAssignment = await tx.userRole.findFirst({
        where: {
          userId: targetUser.id,
          roleId: role.id,
          journalId: id,
        },
      });

      const otherPrimaryAssignment = await tx.userRole.findFirst({
        where: {
          userId: targetUser.id,
          active: true,
          primary: true,
          ...(existingAssignment
            ? {
                id: {
                  not: existingAssignment.id,
                },
              }
            : {}),
        },
        select: {
          id: true,
        },
      });

      await tx.userRole.updateMany({
        where: {
          journalId: id,
          roleId: role.id,
          active: true,
        },
        data: {
          active: false,
          primary: false,
        },
      });

      const primary = !otherPrimaryAssignment;

      const assignment = existingAssignment
        ? await tx.userRole.update({
            where: {
              id: existingAssignment.id,
            },
            data: {
              active: true,
              primary,
            },
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  institution: true,
                  active: true,
                },
              },
              role: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                },
              },
            },
          })
        : await tx.userRole.create({
            data: {
              userId: targetUser.id,
              roleId: role.id,
              journalId: id,
              active: true,
              primary,
            },
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  institution: true,
                  active: true,
                },
              },
              role: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                },
              },
            },
          });

      return {
        assignment,
        previousAssignments,
        notifyAssigned: !existingAssignment?.active,
      };
    });

    const previousIds = result.previousAssignments.map(
      (entry) => entry.user.id,
    );

    const replaced =
      previousIds.length > 0 &&
      !(previousIds.length === 1 && previousIds[0] === dto.userId);

    await this.audit.log({
      userId: user.sub,
      action: replaced
        ? "journal.managing_editor.replace"
        : "journal.managing_editor.assign",
      entityType: "Journal",
      entityId: id,
      journalId: id,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        managingEditors: result.previousAssignments.map((entry) => ({
          userId: entry.user.id,
          fullName: entry.user.fullName,
          email: entry.user.email,
        })),
      },
      newValues: {
        managingEditor: {
          userId: result.assignment.user.id,
          fullName: result.assignment.user.fullName,
          email: result.assignment.user.email,
        },
      },
    });

    if (result.notifyAssigned) {
      await this.notifyEditorialRoleAssigned(id, result.assignment);
    }

    return result.assignment;
  }
  async assignEditorInChief(
    id: string,
    dto: AssignJournalStaffDto,
    user: RequestUser,
  ) {
    return this.assignExclusiveEditorialRole(
      id,
      dto.userId,
      ROLE_KEYS.editorInChief,
      "Editor-in-Chief",
      "editor_in_chief",
      user,
    );
  }

  async assignHandlingEditor(
    id: string,
    dto: AssignJournalStaffDto,
    user: RequestUser,
  ) {
    return this.assignMultipleEditorialRole(
      id,
      dto.userId,
      ROLE_KEYS.handlingEditor,
      "Handling Editor",
      "handling_editor",
      user,
    );
  }

  async assignProductionEditor(
    id: string,
    dto: AssignJournalStaffDto,
    user: RequestUser,
  ) {
    return this.assignMultipleEditorialRole(
      id,
      dto.userId,
      ROLE_KEYS.productionEditor,
      "Production Editor",
      "production_editor",
      user,
    );
  }

  async removeEditorialStaff(
    id: string,
    assignmentId: string,
    user: RequestUser,
  ) {
    await this.requireJournal(id);

    const assignment = await this.prisma.userRole.findFirst({
      where: {
        id: assignmentId,
        journalId: id,
        active: true,
        role: {
          key: {
            in: [
              ROLE_KEYS.editorInChief,
              ROLE_KEYS.managingEditor,
              ROLE_KEYS.handlingEditor,
              ROLE_KEYS.productionEditor,
            ],
          },
        },
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        role: {
          select: {
            id: true,
            key: true,
            name: true,
          },
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException(
        "Active editorial staff assignment not found",
      );
    }

    const updated = await this.prisma.userRole.update({
      where: {
        id: assignment.id,
      },
      data: {
        active: false,
        primary: false,
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            institution: true,
            active: true,
          },
        },
        role: {
          select: {
            id: true,
            key: true,
            name: true,
          },
        },
      },
    });

    await this.audit.log({
      userId: user.sub,
      action: "journal.editorial_staff.remove",
      entityType: "Journal",
      entityId: id,
      journalId: id,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        assignmentId: assignment.id,
        userId: assignment.user.id,
        fullName: assignment.user.fullName,
        email: assignment.user.email,
        roleKey: assignment.role.key,
        roleName: assignment.role.name,
        active: true,
      },
      newValues: {
        assignmentId: updated.id,
        active: false,
      },
    });

    return updated;
  }

  private async assignExclusiveEditorialRole(
    journalId: string,
    userId: string,
    roleKey: string,
    roleLabel: string,
    auditKey: string,
    user: RequestUser,
  ) {
    await this.requireJournal(journalId);

    const result = await this.prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findFirst({
        where: {
          id: userId,
          active: true,
          deletedAt: null,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      });

      if (!targetUser) {
        throw new NotFoundException("Active user not found");
      }

      const role = await tx.role.findUnique({
        where: {
          key: roleKey,
        },
        select: {
          id: true,
          key: true,
          name: true,
          active: true,
        },
      });

      if (!role || !role.active) {
        throw new NotFoundException(`${roleLabel} role not found`);
      }

      const previousAssignments = await tx.userRole.findMany({
        where: {
          journalId,
          roleId: role.id,
          active: true,
        },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
            },
          },
        },
      });

      const existingAssignment = await tx.userRole.findFirst({
        where: {
          userId: targetUser.id,
          roleId: role.id,
          journalId,
        },
      });

      const otherPrimaryAssignment = await tx.userRole.findFirst({
        where: {
          userId: targetUser.id,
          active: true,
          primary: true,
          ...(existingAssignment
            ? {
                id: {
                  not: existingAssignment.id,
                },
              }
            : {}),
        },
        select: {
          id: true,
        },
      });

      await tx.userRole.updateMany({
        where: {
          journalId,
          roleId: role.id,
          active: true,
        },
        data: {
          active: false,
          primary: false,
        },
      });

      const primary = !otherPrimaryAssignment;

      const assignment = existingAssignment
        ? await tx.userRole.update({
            where: {
              id: existingAssignment.id,
            },
            data: {
              active: true,
              primary,
            },
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  institution: true,
                  active: true,
                },
              },
              role: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                },
              },
            },
          })
        : await tx.userRole.create({
            data: {
              userId: targetUser.id,
              roleId: role.id,
              journalId,
              active: true,
              primary,
            },
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  institution: true,
                  active: true,
                },
              },
              role: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                },
              },
            },
          });

      return {
        assignment,
        previousAssignments,
        notifyAssigned: !existingAssignment?.active,
      };
    });

    const previousIds = result.previousAssignments.map(
      (entry) => entry.user.id,
    );

    const replaced =
      previousIds.length > 0 &&
      !(previousIds.length === 1 && previousIds[0] === userId);

    await this.audit.log({
      userId: user.sub,
      action: replaced
        ? `journal.${auditKey}.replace`
        : `journal.${auditKey}.assign`,
      entityType: "Journal",
      entityId: journalId,
      journalId,
      activeRoleKey: user.activeRoleKey,
      previousValues: {
        assignments: result.previousAssignments.map((entry) => ({
          userId: entry.user.id,
          fullName: entry.user.fullName,
          email: entry.user.email,
        })),
      },
      newValues: {
        assignment: {
          userId: result.assignment.user.id,
          fullName: result.assignment.user.fullName,
          email: result.assignment.user.email,
          roleKey: result.assignment.role.key,
        },
      },
    });

    if (result.notifyAssigned) {
      await this.notifyEditorialRoleAssigned(journalId, result.assignment);
    }

    return result.assignment;
  }

  private async assignMultipleEditorialRole(
    journalId: string,
    userId: string,
    roleKey: string,
    roleLabel: string,
    auditKey: string,
    user: RequestUser,
  ) {
    await this.requireJournal(journalId);

    let notifyAssigned = false;
    const assignment = await this.prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findFirst({
        where: {
          id: userId,
          active: true,
          deletedAt: null,
        },
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      });

      if (!targetUser) {
        throw new NotFoundException("Active user not found");
      }

      const role = await tx.role.findUnique({
        where: {
          key: roleKey,
        },
        select: {
          id: true,
          key: true,
          name: true,
          active: true,
        },
      });

      if (!role || !role.active) {
        throw new NotFoundException(`${roleLabel} role not found`);
      }

      const existingAssignment = await tx.userRole.findFirst({
        where: {
          userId: targetUser.id,
          roleId: role.id,
          journalId,
        },
      });

      if (existingAssignment?.active) {
        return tx.userRole.update({
          where: {
            id: existingAssignment.id,
          },
          data: {},
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                institution: true,
                active: true,
              },
            },
            role: {
              select: {
                id: true,
                key: true,
                name: true,
              },
            },
          },
        });
      }

      const otherPrimaryAssignment = await tx.userRole.findFirst({
        where: {
          userId: targetUser.id,
          active: true,
          primary: true,
          ...(existingAssignment
            ? {
                id: {
                  not: existingAssignment.id,
                },
              }
            : {}),
        },
        select: {
          id: true,
        },
      });

      notifyAssigned = true;
      const primary = !otherPrimaryAssignment;

      return existingAssignment
        ? tx.userRole.update({
            where: {
              id: existingAssignment.id,
            },
            data: {
              active: true,
              primary,
            },
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  institution: true,
                  active: true,
                },
              },
              role: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                },
              },
            },
          })
        : tx.userRole.create({
            data: {
              userId: targetUser.id,
              roleId: role.id,
              journalId,
              active: true,
              primary,
            },
            include: {
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  institution: true,
                  active: true,
                },
              },
              role: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                },
              },
            },
          });
    });

    await this.audit.log({
      userId: user.sub,
      action: `journal.${auditKey}.assign`,
      entityType: "Journal",
      entityId: journalId,
      journalId,
      activeRoleKey: user.activeRoleKey,
      newValues: {
        assignmentId: assignment.id,
        userId: assignment.user.id,
        fullName: assignment.user.fullName,
        email: assignment.user.email,
        roleKey: assignment.role.key,
      },
    });

    if (notifyAssigned) {
      await this.notifyEditorialRoleAssigned(journalId, assignment);
    }

    return assignment;
  }
  private async notifyEditorialRoleAssigned(
    journalId: string,
    assignment: {
      user: { email: string; fullName: string | null };
      role: { name: string };
    },
  ) {
    try {
      const journal = await this.prisma.journal.findUnique({
        where: { id: journalId },
        select: { name: true, shortName: true },
      });
      if (!journal) {
        console.warn("Role assignment notification journal unavailable.");
        return;
      }
      await this.communications.sendJournalEmail({
        ...buildRoleChangedEmail({
          roleName: assignment.role.name,
          journal,
        }),
        toEmail: assignment.user.email,
        recipientType: "User",
        recipientName: assignment.user.fullName ?? undefined,
        idempotencyKey: `role-assigned:${randomUUID()}`,
      });
    } catch {
      console.warn("Role assignment saved, but its email notification failed.");
    }
  }

  private async upsertReviewReminderRule(
    journalId: string,
    daysBeforeDue: number,
  ) {
    const offsetDays = -Math.abs(daysBeforeDue);

    await this.prisma.$transaction(async (tx) => {
      await tx.reminderRule.updateMany({
        where: {
          journalId,
          category: "REVIEW_DEADLINE",
          relativeTo: "REVIEW_DUE_AT",
          active: true,
        },
        data: {
          active: false,
        },
      });

      await tx.reminderRule.upsert({
        where: {
          journalId_category_offsetDays_relativeTo: {
            journalId,
            category: "REVIEW_DEADLINE",
            offsetDays,
            relativeTo: "REVIEW_DUE_AT",
          },
        },
        update: {
          name: "Review deadline reminder",
          recipientTypes: ["REVIEWER"],
          active: true,
        },
        create: {
          journalId,
          name: "Review deadline reminder",
          category: "REVIEW_DEADLINE",
          offsetDays,
          relativeTo: "REVIEW_DUE_AT",
          recipientTypes: ["REVIEWER"],
          active: true,
        },
      });
    });
  }
  private assertJournalSettingsPayload(
    dto: UpdateJournalDto,
    user: RequestUser,
  ) {
    if (user.permissions.includes(PERMISSIONS.journalsUpdate)) {
      return;
    }

    const allowedFields = new Set([
      "reviewModel",
      "defaultInvitationResponseDays",
      "defaultReviewDays",
      "defaultRevisionDays",
      "reviewReminderDaysBeforeDue",
      "manuscriptIdFormat",
      "versionIdFormat",
      "timeZone",
      "doiEnabled",
      "doiPrefix",
      "doiSuffixPattern",
      "crossrefDepositorName",
      "crossrefDepositorEmail",
      "crossrefDepositEnabled",
    ]);

    const forbiddenFields = Object.keys(dto).filter(
      (field) => !allowedFields.has(field),
    );

    if (forbiddenFields.length > 0) {
      throw new ForbiddenException(
        `You do not have permission to update these journal fields: ${forbiddenFields.join(", ")}`,
      );
    }
  }

  private issuePublicationJobId(issueId: string) {
    return `issue-publication-${issueId}`;
  }

  private async removeIssuePublicationJob(issueId: string) {
    const job = await this.issuePublicationQueue.getJob(
      this.issuePublicationJobId(issueId),
    );

    if (job) {
      await job.remove();
    }
  }

  private async enqueueIssuePublication(issueId: string, scheduledAt: Date) {
    await this.removeIssuePublicationJob(issueId);

    await this.issuePublicationQueue.add(
      ISSUE_PUBLICATION_JOB,
      {
        issueId,
        scheduledAt: scheduledAt.toISOString(),
      },
      {
        jobId: this.issuePublicationJobId(issueId),
        delay: Math.max(0, scheduledAt.getTime() - Date.now()),
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    );
  }

  private async requireIssueInJournal(
    journalId: string,
    volumeId: string,
    issueId: string,
  ) {
    await this.requireJournal(journalId);

    const volume = await this.prisma.volume.findFirst({
      where: {
        id: volumeId,
        journalId,
      },
      select: { id: true },
    });

    if (!volume) {
      throw new NotFoundException("Volume not found");
    }

    const issue = await this.prisma.issue.findFirst({
      where: {
        id: issueId,
        volumeId,
      },
    });

    if (!issue) {
      throw new NotFoundException("Issue not found");
    }

    return issue;
  }

  private assertJournalAdminAccess(journalId: string, user: RequestUser) {
    if (user.permissions.includes(PERMISSIONS.journalsUpdate)) {
      return;
    }

    if (
      user.permissions.includes(PERMISSIONS.journalsManage) &&
      user.journalIds.includes(journalId)
    ) {
      return;
    }

    throw new ForbiddenException(
      "You do not have permission to manage this journal",
    );
  }
  private async requireJournal(id: string) {
    const journal = await this.prisma.journal.findFirst({
      where: {
        id,
        deletedAt: null,
      },
    });

    if (!journal) {
      throw new NotFoundException("Journal not found");
    }

    return journal;
  }

  private async assertDoiCodeCanChange(journalId: string) {
    const [manuscriptDoi, productionDoi, publicationDoi] = await Promise.all([
      this.prisma.manuscript.findFirst({
        where: {
          journalId,
          doi: { not: null },
        },
        select: { id: true },
      }),
      this.prisma.productionRecord.findFirst({
        where: {
          manuscript: { journalId },
          doi: { not: null },
        },
        select: { id: true },
      }),
      this.prisma.publishedArticle.findFirst({
        where: {
          manuscript: { journalId },
          doi: { not: null },
        },
        select: { id: true },
      }),
    ]);

    if (manuscriptDoi || productionDoi || publicationDoi) {
      throw new ConflictException(
        "DOI code cannot be changed after the journal has registered DOI-bearing content.",
      );
    }
  }

  private createData(dto: CreateJournalDto): Prisma.JournalCreateInput {
    return {
      name: dto.name.trim(),
      shortName: dto.shortName.trim().toUpperCase(),
      contactEmail: dto.contactEmail.trim().toLowerCase(),
      ...(dto.doiCode !== undefined
        ? { doiCode: dto.doiCode.trim().toLowerCase() }
        : {}),
      ...(dto.issn !== undefined
        ? { issn: dto.issn.trim().toUpperCase() }
        : {}),
      ...(dto.eIssn !== undefined
        ? { eIssn: dto.eIssn.trim().toUpperCase() }
        : {}),
      ...(dto.publisher !== undefined
        ? { publisher: this.optionalText(dto.publisher) }
        : {}),
      ...(dto.website !== undefined
        ? { website: this.optionalText(dto.website) }
        : {}),
      ...(dto.editorialOfficeAddress !== undefined
        ? {
            editorialOfficeAddress: this.optionalText(
              dto.editorialOfficeAddress,
            ),
          }
        : {}),
      ...(dto.defaultLanguage !== undefined
        ? { defaultLanguage: dto.defaultLanguage.trim().toLowerCase() }
        : {}),
      ...(dto.supportedLanguages !== undefined
        ? {
            supportedLanguages: this.normalizeLanguages(dto.supportedLanguages),
          }
        : {}),
      ...(dto.reviewModel !== undefined
        ? { reviewModel: dto.reviewModel as ReviewModel }
        : {}),
      ...(dto.defaultInvitationResponseDays !== undefined
        ? {
            defaultInvitationResponseDays: dto.defaultInvitationResponseDays,
          }
        : {}),
      ...(dto.defaultReviewDays !== undefined
        ? { defaultReviewDays: dto.defaultReviewDays }
        : {}),
      ...(dto.defaultRevisionDays !== undefined
        ? { defaultRevisionDays: dto.defaultRevisionDays }
        : {}),
      ...(dto.manuscriptIdFormat !== undefined
        ? { manuscriptIdFormat: dto.manuscriptIdFormat.trim() }
        : {}),
      ...(dto.versionIdFormat !== undefined
        ? { versionIdFormat: dto.versionIdFormat.trim() }
        : {}),
      ...(dto.timeZone !== undefined ? { timeZone: dto.timeZone.trim() } : {}),
      active: false,
    };
  }

  private updateData(dto: UpdateJournalDto): Prisma.JournalUpdateInput {
    const data: Prisma.JournalUpdateInput = {};

    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.shortName !== undefined) {
      data.shortName = dto.shortName.trim().toUpperCase();
    }
    if (dto.doiCode !== undefined) {
      data.doiCode = dto.doiCode.trim().toLowerCase();
    }
    if (dto.issn !== undefined) {
      data.issn = dto.issn.trim().toUpperCase();
    }
    if (dto.eIssn !== undefined) {
      data.eIssn = dto.eIssn.trim().toUpperCase();
    }
    if (dto.publisher !== undefined) {
      data.publisher = this.optionalText(dto.publisher);
    }
    if (dto.website !== undefined) {
      data.website = this.optionalText(dto.website);
    }
    if (dto.contactEmail !== undefined) {
      data.contactEmail = dto.contactEmail.trim().toLowerCase();
    }
    if (dto.editorialOfficeAddress !== undefined) {
      data.editorialOfficeAddress = this.optionalText(
        dto.editorialOfficeAddress,
      );
    }
    if (dto.defaultLanguage !== undefined) {
      data.defaultLanguage = dto.defaultLanguage.trim().toLowerCase();
    }
    if (dto.supportedLanguages !== undefined) {
      data.supportedLanguages = this.normalizeLanguages(dto.supportedLanguages);
    }
    if (dto.reviewModel !== undefined) {
      data.reviewModel = dto.reviewModel as ReviewModel;
    }
    if (dto.defaultInvitationResponseDays !== undefined) {
      data.defaultInvitationResponseDays = dto.defaultInvitationResponseDays;
    }
    if (dto.defaultReviewDays !== undefined) {
      data.defaultReviewDays = dto.defaultReviewDays;
    }
    if (dto.defaultRevisionDays !== undefined) {
      data.defaultRevisionDays = dto.defaultRevisionDays;
    }
    if (dto.manuscriptIdFormat !== undefined) {
      data.manuscriptIdFormat = dto.manuscriptIdFormat.trim();
    }
    if (dto.versionIdFormat !== undefined) {
      data.versionIdFormat = dto.versionIdFormat.trim();
    }
    if (dto.timeZone !== undefined) {
      data.timeZone = dto.timeZone.trim();
    }

    return data;
  }

  private async upsertDoiSettings(journalId: string, dto: UpdateJournalDto) {
    const settings: Array<{
      key: string;
      value: Prisma.InputJsonValue;
    }> = [];

    if (dto.doiEnabled !== undefined) {
      settings.push({
        key: "doi.enabled",
        value: dto.doiEnabled,
      });
    }

    if (dto.doiPrefix !== undefined) {
      settings.push({
        key: "doi.prefix",
        value: dto.doiPrefix.trim(),
      });
    }

    if (dto.doiSuffixPattern !== undefined) {
      settings.push({
        key: "doi.suffixPattern",
        value: dto.doiSuffixPattern.trim(),
      });
    }

    if (dto.crossrefDepositorName !== undefined) {
      settings.push({
        key: "crossref.depositorName",
        value: dto.crossrefDepositorName.trim(),
      });
    }

    if (dto.crossrefDepositorEmail !== undefined) {
      settings.push({
        key: "crossref.depositorEmail",
        value: dto.crossrefDepositorEmail.trim().toLowerCase(),
      });
    }

    if (dto.crossrefDepositEnabled !== undefined) {
      settings.push({
        key: "crossref.depositEnabled",
        value: dto.crossrefDepositEnabled,
      });
    }

    for (const setting of settings) {
      await this.prisma.journalSetting.upsert({
        where: {
          journalId_key: {
            journalId,
            key: setting.key,
          },
        },
        create: {
          journalId,
          key: setting.key,
          value: setting.value,
        },
        update: {
          value: setting.value,
        },
      });
    }
  }

  private stringSetting(value: Prisma.JsonValue | undefined) {
    return typeof value === "string" && value.trim() ? value.trim() : null;
  }

  private booleanSetting(
    value: Prisma.JsonValue | undefined,
    fallback: boolean,
  ) {
    return typeof value === "boolean" ? value : fallback;
  }

  private normalizeLanguages(values: string[]) {
    return Array.from(
      new Set(
        values.map((value) => value.trim().toLowerCase()).filter(Boolean),
      ),
    );
  }

  private optionalText(value: string) {
    const normalized = value.trim();
    return normalized.length ? normalized : null;
  }

  private snapshot(journal: {
    name: string;
    shortName: string;
    doiCode: string | null;
    issn: string | null;
    eIssn: string | null;
    publisher: string | null;
    website: string | null;
    contactEmail: string;
    editorialOfficeAddress: string | null;
    defaultLanguage: string;
    supportedLanguages: string[];
    reviewModel: ReviewModel;
    defaultInvitationResponseDays: number;
    defaultReviewDays: number;
    defaultRevisionDays: number;
    manuscriptIdFormat: string;
    versionIdFormat: string;
    timeZone: string;
    active: boolean;
  }) {
    return {
      name: journal.name,
      shortName: journal.shortName,
      doiCode: journal.doiCode,
      issn: journal.issn,
      eIssn: journal.eIssn,
      publisher: journal.publisher,
      website: journal.website,
      contactEmail: journal.contactEmail,
      editorialOfficeAddress: journal.editorialOfficeAddress,
      defaultLanguage: journal.defaultLanguage,
      supportedLanguages: journal.supportedLanguages,
      reviewModel: journal.reviewModel,
      defaultInvitationResponseDays: journal.defaultInvitationResponseDays,
      defaultReviewDays: journal.defaultReviewDays,
      defaultRevisionDays: journal.defaultRevisionDays,
      manuscriptIdFormat: journal.manuscriptIdFormat,
      versionIdFormat: journal.versionIdFormat,
      timeZone: journal.timeZone,
      active: journal.active,
    };
  }

  private rethrowUniqueConflict(error: unknown): void {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new ConflictException(
        "A journal with the same acronym or DOI code already exists.",
      );
    }
  }
}
