import "reflect-metadata";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";
import { EmailTemplatesController } from "./email-templates.controller";
import {
  findEmailTemplate,
  listEmailTemplates,
} from "./email-template-catalog";

describe("Read-only email template catalog", () => {
  const controller = new EmailTemplatesController();
  const administrator = {
    activeRoleKey: "SYSTEM_ADMINISTRATOR",
  } as RequestUser;

  it.each(["AUTHOR", "MANAGING_EDITOR", "HANDLING_EDITOR", "REVIEWER"])(
    "rejects the active %s role",
    async (activeRoleKey) => {
      const user = { activeRoleKey } as RequestUser;
      expect(() => controller.list(user)).toThrow(ForbiddenException);
      await expect(controller.detail(user, "password-reset")).rejects.toThrow(
        ForbiddenException,
      );
    },
  );

  it("allows the administrator to inspect the catalog", () => {
    expect(controller.list(administrator).items.length).toBeGreaterThan(0);
  });

  it("supports category and communication-type search", () => {
    const entries = listEmailTemplates("password reset", "ACCOUNT");
    expect(entries.map((entry) => entry.id)).toEqual(["password-reset"]);
    expect(
      listEmailTemplates("", "PRODUCTION").every(
        (entry) => entry.category === "PRODUCTION",
      ),
    ).toBe(true);
  });

  it("previews the implemented account security notification", () => {
    const entry = findEmailTemplate("declared-account_security");
    expect(entry?.status).toBe("IMPLEMENTED");
    expect(entry?.preview?.text).toContain("password");
    expect(entry?.preview?.text).toContain(
      "Existing sessions have been revoked",
    );
    expect(entry?.preview?.htmlKind).toBe("SHARED_TEMPLATE");
  });

  it("keeps unverified declarations without invented previews", () => {
    const entries = listEmailTemplates().filter(
      (entry) => entry.status === "DECLARED_UNVERIFIED",
    );
    for (const entry of entries) {
      expect(findEmailTemplate(entry.id)?.preview).toBeNull();
    }
  });

  it("previews the shared submission acknowledgement", () => {
    const preview = findEmailTemplate("submission-acknowledgement")?.preview;
    expect(preview?.text).toContain(
      "We confirm that your manuscript has been received",
    );
    expect(preview?.text).toContain("Manuscript ID: [Manuscript ID]");
    expect(preview?.text).toContain("[Journal name]");
    expect(preview?.text).toContain(
      "It does not constitute acceptance for peer review or publication.",
    );
    expect(preview?.htmlKind).toBe("SHARED_TEMPLATE");
  });

  it("never includes active URLs or token parameters in available previews", () => {
    for (const item of listEmailTemplates()) {
      const preview = findEmailTemplate(item.id)?.preview;
      if (!preview) continue;
      expect(
        `${preview.subject}\n${preview.text}\n${preview.html}`,
      ).not.toMatch(/https?:\/\/|token=|\bhref\s*=/i);
    }
  });

  it("returns not found for an unknown entry", async () => {
    await expect(controller.detail(administrator, "missing")).rejects.toThrow(
      NotFoundException,
    );
  });
});
