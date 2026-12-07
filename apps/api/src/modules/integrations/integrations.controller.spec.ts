import { IntegrationsController } from "./integrations.controller";
import { ForbiddenException } from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";
describe("Integration administration boundaries", () => {
  const settings: any = {
    dashboard: jest.fn(),
    save: jest.fn(),
    saveJournal: jest.fn(),
    checkConnections: jest.fn(),
  };
  const pub: any = { retry: jest.fn(), requeuePublished: jest.fn() };
  const controller = new IntegrationsController(settings, pub, {} as never);
  it.each([
    "REGISTERED_USER",
    "AUTHOR",
    "REVIEWER",
    "EDITOR_IN_CHIEF",
    "MANAGING_EDITOR",
  ])("rejects %s for platform administration", (role) => {
    const u = { activeRoleKey: role } as RequestUser;
    expect(() => controller.dashboard(u)).toThrow(ForbiddenException);
    expect(() => controller.check(u)).toThrow(ForbiddenException);
    expect(() => controller.reconcile("j1", {}, u)).toThrow(ForbiddenException);
  });
  it("allows the active system administrator", () => {
    controller.dashboard({
      activeRoleKey: "SYSTEM_ADMINISTRATOR",
    } as RequestUser);
    expect(settings.dashboard).toHaveBeenCalled();
  });
});
