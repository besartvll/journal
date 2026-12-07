import { PERMISSIONS } from "@jms/shared";
import { ConflictException } from "@nestjs/common";
import { JournalsService } from "./journals.service";

describe("JournalsService", () => {
  const user = {
    sub: "user-1",
    email: "admin@example.org",
    sessionId: "session-1",
    permissions: [PERMISSIONS.journalsUpdate],
    roleKeys: ["SYSTEM_ADMINISTRATOR"],
    activeRoleKey: "SYSTEM_ADMINISTRATOR",
    journalIds: [],
  };

  const baseJournal = {
    id: "journal-1",
    name: "Journal of Economy and its Applications",
    shortName: "JEA",
    doiCode: "jea",
    issn: "2217-7973",
    eIssn: null,
    publisher: "Ilirias Research Institute",
    website: "http://ilirias.com/jea/",
    contactEmail: "jea@example.org",
    editorialOfficeAddress: null,
    logoFileId: null,
    defaultLanguage: "en",
    supportedLanguages: ["en"],
    reviewModel: "DOUBLE_BLIND",
    defaultInvitationResponseDays: 7,
    defaultReviewDays: 21,
    defaultRevisionDays: 30,
    manuscriptIdFormat: "{YY}-{JOURNAL}-{SEQ4}",
    versionIdFormat: "{MANUSCRIPT}-{VERSION3}",
    timeZone: "Europe/Budapest",
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  function setup() {
    const tx = {
      user: {
        findFirst: jest.fn(),
      },
      role: {
        findUnique: jest.fn(),
      },
      userRole: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
    };

    const prisma = {
      journal: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      userRole: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      manuscript: {
        findFirst: jest.fn(),
      },
      productionRecord: {
        findFirst: jest.fn(),
      },
      publishedArticle: {
        findFirst: jest.fn(),
      },
      $transaction: jest.fn((callback: any) => callback(tx)),
    };

    const audit = {
      log: jest.fn(),
    };

    const issuePublicationQueue = {
      add: jest.fn(),
      getJob: jest.fn(),
    };

    return {
      prisma,
      tx,
      audit,
      issuePublicationQueue,
      service: new JournalsService(
        prisma as any,
        audit as any,
        issuePublicationQueue as any,

        { sendJournalEmail: jest.fn().mockResolvedValue(undefined) } as never,
      ),
    };
  }

  it("lists only active public journals", async () => {
    const { prisma, service } = setup();
    prisma.journal.findMany.mockResolvedValue([baseJournal]);

    await service.listPublic();

    expect(prisma.journal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          active: true,
        },
      }),
    );
  });

  it("creates a journal and normalizes acronym and DOI code", async () => {
    const { prisma, audit, service } = setup();

    prisma.journal.create.mockImplementation(({ data }: any) =>
      Promise.resolve({
        ...baseJournal,
        ...data,
      }),
    );

    const result = await service.create(
      {
        name: "New Journal",
        shortName: "nj",
        doiCode: "nj",
        contactEmail: "EDITOR@EXAMPLE.ORG",
      },
      user,
    );

    expect(prisma.journal.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: "New Journal",
        shortName: "NJ",
        doiCode: "nj",
        contactEmail: "editor@example.org",
        active: false,
      }),
    });

    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.create",
        entityType: "Journal",
      }),
    );

    expect(result.shortName).toBe("NJ");
  });

  it("prevents DOI code changes after DOI-bearing content exists", async () => {
    const { prisma, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);
    prisma.manuscript.findFirst.mockResolvedValue({ id: "manuscript-1" });
    prisma.productionRecord.findFirst.mockResolvedValue(null);
    prisma.publishedArticle.findFirst.mockResolvedValue(null);

    await expect(
      service.update(
        "journal-1",
        {
          doiCode: "changed",
        },
        user,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.journal.update).not.toHaveBeenCalled();
  });

  it("deactivates a journal and writes an audit event", async () => {
    const { prisma, audit, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);
    prisma.journal.update.mockResolvedValue({
      ...baseJournal,
      active: false,
    });

    const result = await service.deactivate("journal-1", user);

    expect(result.active).toBe(false);
    expect(prisma.journal.update).toHaveBeenCalledWith({
      where: { id: "journal-1" },
      data: { active: false },
    });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.deactivate",
      }),
    );
  });

  it("activates an inactive journal and writes an audit event", async () => {
    const { prisma, audit, service } = setup();

    prisma.journal.findFirst.mockResolvedValue({
      ...baseJournal,
      active: false,
    });
    prisma.journal.update.mockResolvedValue(baseJournal);

    const result = await service.activate("journal-1", user);

    expect(result.active).toBe(true);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.activate",
      }),
    );
  });
  it("lists active editorial staff for a journal", async () => {
    const { prisma, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);

    prisma.userRole.findMany.mockResolvedValue([
      {
        id: "assignment-1",
        journalId: "journal-1",
        active: true,
        primary: true,
        user: {
          id: "manager-1",
          fullName: "Managing Editor",
          email: "manager@example.org",
          institution: "Ilirias Research Institute",
          active: true,
        },
        role: {
          id: "role-managing",
          key: "MANAGING_EDITOR",
          name: "Managing Editor",
        },
      },
    ]);

    const result = await service.staff("journal-1");

    expect(result).toHaveLength(1);
    expect(result[0].role.key).toBe("MANAGING_EDITOR");

    expect(prisma.userRole.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          journalId: "journal-1",
          active: true,
        }),
      }),
    );
  });

  it("assigns a Managing Editor when none is currently active", async () => {
    const { prisma, tx, audit, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);

    tx.user.findFirst.mockResolvedValue({
      id: "manager-new",
      fullName: "New Managing Editor",
      email: "new.manager@example.org",
    });

    tx.role.findUnique.mockResolvedValue({
      id: "role-managing",
      key: "MANAGING_EDITOR",
      name: "Managing Editor",
      active: true,
    });

    tx.userRole.findMany.mockResolvedValue([]);

    tx.userRole.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    tx.userRole.updateMany.mockResolvedValue({
      count: 0,
    });

    tx.userRole.create.mockResolvedValue({
      id: "assignment-new",
      userId: "manager-new",
      roleId: "role-managing",
      journalId: "journal-1",
      active: true,
      primary: true,
      user: {
        id: "manager-new",
        fullName: "New Managing Editor",
        email: "new.manager@example.org",
        institution: "Ilirias Research Institute",
        active: true,
      },
      role: {
        id: "role-managing",
        key: "MANAGING_EDITOR",
        name: "Managing Editor",
      },
    });

    const result = await service.assignManagingEditor(
      "journal-1",
      { userId: "manager-new" },
      user,
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    expect(tx.userRole.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId: "manager-new",
          roleId: "role-managing",
          journalId: "journal-1",
          active: true,
          primary: true,
        },
      }),
    );

    expect(result.user.id).toBe("manager-new");

    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.managing_editor.assign",
        entityType: "Journal",
        entityId: "journal-1",
        journalId: "journal-1",
      }),
    );
  });

  it("replaces the active Managing Editor and preserves the old assignment as inactive", async () => {
    const { prisma, tx, audit, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);

    tx.user.findFirst.mockResolvedValue({
      id: "manager-new",
      fullName: "New Managing Editor",
      email: "new.manager@example.org",
    });

    tx.role.findUnique.mockResolvedValue({
      id: "role-managing",
      key: "MANAGING_EDITOR",
      name: "Managing Editor",
      active: true,
    });

    tx.userRole.findMany.mockResolvedValue([
      {
        id: "assignment-old",
        userId: "manager-old",
        roleId: "role-managing",
        journalId: "journal-1",
        active: true,
        primary: true,
        user: {
          id: "manager-old",
          fullName: "Old Managing Editor",
          email: "old.manager@example.org",
        },
      },
    ]);

    tx.userRole.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    tx.userRole.updateMany.mockResolvedValue({
      count: 1,
    });

    tx.userRole.create.mockResolvedValue({
      id: "assignment-new",
      userId: "manager-new",
      roleId: "role-managing",
      journalId: "journal-1",
      active: true,
      primary: true,
      user: {
        id: "manager-new",
        fullName: "New Managing Editor",
        email: "new.manager@example.org",
        institution: "Ilirias Research Institute",
        active: true,
      },
      role: {
        id: "role-managing",
        key: "MANAGING_EDITOR",
        name: "Managing Editor",
      },
    });

    const result = await service.assignManagingEditor(
      "journal-1",
      { userId: "manager-new" },
      user,
    );

    expect(tx.userRole.updateMany).toHaveBeenCalledWith({
      where: {
        journalId: "journal-1",
        roleId: "role-managing",
        active: true,
      },
      data: {
        active: false,
        primary: false,
      },
    });

    expect(result.user.id).toBe("manager-new");

    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.managing_editor.replace",
        entityType: "Journal",
        entityId: "journal-1",
        journalId: "journal-1",
      }),
    );
  });

  it("reactivates an existing historical Managing Editor assignment", async () => {
    const { prisma, tx, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);

    tx.user.findFirst.mockResolvedValue({
      id: "manager-old",
      fullName: "Returning Managing Editor",
      email: "returning.manager@example.org",
    });

    tx.role.findUnique.mockResolvedValue({
      id: "role-managing",
      key: "MANAGING_EDITOR",
      name: "Managing Editor",
      active: true,
    });

    tx.userRole.findMany.mockResolvedValue([]);

    tx.userRole.findFirst
      .mockResolvedValueOnce({
        id: "historical-assignment",
        userId: "manager-old",
        roleId: "role-managing",
        journalId: "journal-1",
        active: false,
        primary: false,
      })
      .mockResolvedValueOnce(null);

    tx.userRole.updateMany.mockResolvedValue({
      count: 0,
    });

    tx.userRole.update.mockResolvedValue({
      id: "historical-assignment",
      userId: "manager-old",
      roleId: "role-managing",
      journalId: "journal-1",
      active: true,
      primary: true,
      user: {
        id: "manager-old",
        fullName: "Returning Managing Editor",
        email: "returning.manager@example.org",
        institution: "Ilirias Research Institute",
        active: true,
      },
      role: {
        id: "role-managing",
        key: "MANAGING_EDITOR",
        name: "Managing Editor",
      },
    });

    await service.assignManagingEditor(
      "journal-1",
      { userId: "manager-old" },
      user,
    );

    expect(tx.userRole.create).not.toHaveBeenCalled();

    expect(tx.userRole.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "historical-assignment",
        },
        data: {
          active: true,
          primary: true,
        },
      }),
    );
  });

  it("rejects assignment when the target user is not active", async () => {
    const { prisma, tx, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);
    tx.user.findFirst.mockResolvedValue(null);

    await expect(
      service.assignManagingEditor(
        "journal-1",
        { userId: "inactive-user" },
        user,
      ),
    ).rejects.toThrow("Active user not found");

    expect(tx.role.findUnique).not.toHaveBeenCalled();
    expect(tx.userRole.updateMany).not.toHaveBeenCalled();
  });
  it("replaces the active Editor-in-Chief atomically", async () => {
    const { prisma, tx, audit, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);

    tx.user.findFirst.mockResolvedValue({
      id: "chief-new",
      fullName: "New Chief",
      email: "chief.new@example.org",
    });

    tx.role.findUnique.mockResolvedValue({
      id: "role-chief",
      key: "EDITOR_IN_CHIEF",
      name: "Editor-in-Chief",
      active: true,
    });

    tx.userRole.findMany.mockResolvedValue([
      {
        id: "chief-old-assignment",
        userId: "chief-old",
        roleId: "role-chief",
        journalId: "journal-1",
        active: true,
        primary: true,
        user: {
          id: "chief-old",
          fullName: "Old Chief",
          email: "chief.old@example.org",
        },
      },
    ]);

    tx.userRole.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    tx.userRole.updateMany.mockResolvedValue({
      count: 1,
    });

    tx.userRole.create.mockResolvedValue({
      id: "chief-new-assignment",
      userId: "chief-new",
      roleId: "role-chief",
      journalId: "journal-1",
      active: true,
      primary: true,
      user: {
        id: "chief-new",
        fullName: "New Chief",
        email: "chief.new@example.org",
        institution: "Ilirias Research Institute",
        active: true,
      },
      role: {
        id: "role-chief",
        key: "EDITOR_IN_CHIEF",
        name: "Editor-in-Chief",
      },
    });

    const result = await service.assignEditorInChief(
      "journal-1",
      { userId: "chief-new" },
      user,
    );

    expect(prisma.$transaction).toHaveBeenCalled();

    expect(tx.userRole.updateMany).toHaveBeenCalledWith({
      where: {
        journalId: "journal-1",
        roleId: "role-chief",
        active: true,
      },
      data: {
        active: false,
        primary: false,
      },
    });

    expect(result.user.id).toBe("chief-new");

    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.editor_in_chief.replace",
        journalId: "journal-1",
      }),
    );
  });

  it("adds a Handling Editor without deactivating existing Handling Editors", async () => {
    const { prisma, tx, audit, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);

    tx.user.findFirst.mockResolvedValue({
      id: "handling-2",
      fullName: "Second Handling Editor",
      email: "handling2@example.org",
    });

    tx.role.findUnique.mockResolvedValue({
      id: "role-handling",
      key: "HANDLING_EDITOR",
      name: "Handling Editor",
      active: true,
    });

    tx.userRole.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: "some-primary-assignment",
    });

    tx.userRole.create.mockResolvedValue({
      id: "handling-assignment-2",
      userId: "handling-2",
      roleId: "role-handling",
      journalId: "journal-1",
      active: true,
      primary: false,
      user: {
        id: "handling-2",
        fullName: "Second Handling Editor",
        email: "handling2@example.org",
        institution: "Ilirias Research Institute",
        active: true,
      },
      role: {
        id: "role-handling",
        key: "HANDLING_EDITOR",
        name: "Handling Editor",
      },
    });

    const result = await service.assignHandlingEditor(
      "journal-1",
      { userId: "handling-2" },
      user,
    );

    expect(tx.userRole.updateMany).not.toHaveBeenCalled();

    expect(tx.userRole.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          userId: "handling-2",
          roleId: "role-handling",
          journalId: "journal-1",
          active: true,
          primary: false,
        },
      }),
    );

    expect(result.role.key).toBe("HANDLING_EDITOR");

    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.handling_editor.assign",
      }),
    );
  });

  it("adds a Production Editor without deactivating existing Production Editors", async () => {
    const { prisma, tx, audit, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);

    tx.user.findFirst.mockResolvedValue({
      id: "production-2",
      fullName: "Second Production Editor",
      email: "production2@example.org",
    });

    tx.role.findUnique.mockResolvedValue({
      id: "role-production",
      key: "PRODUCTION_EDITOR",
      name: "Production Editor",
      active: true,
    });

    tx.userRole.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    tx.userRole.create.mockResolvedValue({
      id: "production-assignment-2",
      userId: "production-2",
      roleId: "role-production",
      journalId: "journal-1",
      active: true,
      primary: true,
      user: {
        id: "production-2",
        fullName: "Second Production Editor",
        email: "production2@example.org",
        institution: "Ilirias Research Institute",
        active: true,
      },
      role: {
        id: "role-production",
        key: "PRODUCTION_EDITOR",
        name: "Production Editor",
      },
    });

    const result = await service.assignProductionEditor(
      "journal-1",
      { userId: "production-2" },
      user,
    );

    expect(tx.userRole.updateMany).not.toHaveBeenCalled();

    expect(result.role.key).toBe("PRODUCTION_EDITOR");

    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.production_editor.assign",
      }),
    );
  });

  it("removes an active editorial staff assignment without deleting history", async () => {
    const { prisma, audit, service } = setup();

    prisma.journal.findFirst.mockResolvedValue(baseJournal);

    prisma.userRole.findFirst.mockResolvedValue({
      id: "assignment-remove",
      journalId: "journal-1",
      active: true,
      primary: false,
      user: {
        id: "handling-1",
        fullName: "Handling Editor",
        email: "handling@example.org",
      },
      role: {
        id: "role-handling",
        key: "HANDLING_EDITOR",
        name: "Handling Editor",
      },
    });

    prisma.userRole.update.mockResolvedValue({
      id: "assignment-remove",
      journalId: "journal-1",
      active: false,
      primary: false,
      user: {
        id: "handling-1",
        fullName: "Handling Editor",
        email: "handling@example.org",
        institution: "JEA",
        active: true,
      },
      role: {
        id: "role-handling",
        key: "HANDLING_EDITOR",
        name: "Handling Editor",
      },
    });

    const result = await service.removeEditorialStaff(
      "journal-1",
      "assignment-remove",
      user,
    );

    expect(prisma.userRole.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: "assignment-remove",
        },
        data: {
          active: false,
          primary: false,
        },
      }),
    );

    expect(result.active).toBe(false);

    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "journal.editorial_staff.remove",
        entityType: "Journal",
        entityId: "journal-1",
        journalId: "journal-1",
      }),
    );
  });
});
