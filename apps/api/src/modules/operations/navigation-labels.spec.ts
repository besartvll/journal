import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ForbiddenException } from "@nestjs/common";
import { SettingsController } from "./settings.controller";
import {
  NavigationLabelsDto,
  readNavigationLabels,
} from "./navigation-labels.dto";
import type { RequestUser } from "../../common/current-user.decorator";

const user = (role: string) => ({ activeRoleKey: role }) as RequestUser;

describe("Navigation labels", () => {
  function setup(secret = false) {
    const setting = {
      findFirst: jest.fn().mockResolvedValue({
        value: { "admin-users": "Accounts", password: "hidden" },
      }),
      findUnique: jest.fn().mockResolvedValue({ secret }),
      upsert: jest.fn().mockResolvedValue({}),
    };
    const tx = { systemSetting: setting };
    const prisma = {
      systemSetting: setting,
      $transaction: jest.fn((callback) => callback(tx)),
    };
    return {
      controller: new SettingsController(prisma as never),
      prisma,
      setting,
    };
  }
  it("reads only the non-secret navigation setting and allowlisted names", async () => {
    const { controller, setting } = setup();
    await expect(controller.navigationLabels()).resolves.toEqual({
      labels: { "admin-users": "Accounts" },
    });
    expect(setting.findFirst).toHaveBeenCalledWith({
      where: { key: "ui.navigationLabels", secret: false },
      select: { value: true },
    });
  });
  it.each(["AUTHOR", "REGISTERED_USER", "MANAGING_EDITOR", "EDITOR_IN_CHIEF"])(
    "rejects writes by %s before touching the database",
    async (role) => {
      const { controller, prisma } = setup();
      await expect(
        controller.updateNavigationLabels({ labels: [] }, user(role)),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );
  it("saves trimmed names for all workspaces and permits restoring defaults", async () => {
    const { controller, setting } = setup();
    await expect(
      controller.updateNavigationLabels(
        { labels: [{ id: "admin-users", label: " Accounts " }] },
        user("SYSTEM_ADMINISTRATOR"),
      ),
    ).resolves.toEqual({ labels: { "admin-users": "Accounts" } });
    expect(setting.upsert).toHaveBeenCalledWith({
      where: { key: "ui.navigationLabels" },
      update: { value: { "admin-users": "Accounts" } },
      create: {
        key: "ui.navigationLabels",
        value: { "admin-users": "Accounts" },
        secret: false,
      },
    });
    await expect(
      controller.updateNavigationLabels(
        { labels: [] },
        user("SYSTEM_ADMINISTRATOR"),
      ),
    ).resolves.toEqual({ labels: {} });
  });
  it("does not overwrite a secret setting", async () => {
    const { controller, setting } = setup(true);
    await expect(
      controller.updateNavigationLabels(
        { labels: [] },
        user("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow("secret");
    expect(setting.upsert).not.toHaveBeenCalled();
  });
  it.each([
    { labels: [{ id: "unknown", label: "Name" }] },
    { labels: [{ id: "admin-users", label: "   " }] },
    { labels: [{ id: "admin-users", label: "x".repeat(81) }] },
    { labels: [{ id: "admin-users", label: "Line\nBreak" }] },
    {
      labels: [
        { id: "admin-users", label: "First" },
        { id: "admin-users", label: "Second" },
      ],
    },
    { labels: [null] },
  ])("rejects invalid input %j", async (payload) => {
    const errors = await validate(
      plainToInstance(NavigationLabelsDto, payload),
      { whitelist: true, forbidNonWhitelisted: true },
    );
    expect(errors.length).toBeGreaterThan(0);
  });
  it("preserves Unicode names and ignores malformed stored values", () => {
    expect(
      readNavigationLabels({
        "admin-users": "Përdoruesit",
        "admin-roles": "",
        "admin-journals": 7,
        __proto__: "bad",
      }),
    ).toEqual({ "admin-users": "Përdoruesit" });
  });
});
