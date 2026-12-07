import * as argon2 from "argon2";
import { AuthService } from "./auth.service";

describe("Refresh session rotation", () => {
  it("allows only one concurrent refresh to claim a session", async () => {
    const refreshTokenHash = await argon2.hash("refresh-token");
    let revoked = false;
    const prisma = {
      userSession: {
        findUnique: jest.fn(async () => ({
          id: "session",
          userId: "user",
          refreshTokenHash,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60000),
          user: { active: true },
          activeRoleKey: "AUTHOR",
          activeJournalId: null,
        })),
        updateMany: jest.fn(async () => {
          if (revoked) return { count: 0 };
          revoked = true;
          return { count: 1 };
        }),
      },
    };
    const service = new AuthService(
      prisma as never,
      {
        verifyAsync: jest
          .fn()
          .mockResolvedValue({ sub: "user", sessionId: "session" }),
      } as never,
      {} as never,
      {} as never,
    );
    const issue = jest
      .spyOn(
        service as unknown as { issueTokens: () => Promise<unknown> },
        "issueTokens",
      )
      .mockResolvedValue({ accessToken: "new-token" });
    const results = await Promise.allSettled([
      service.refresh("refresh-token"),
      service.refresh("refresh-token"),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === "rejected"),
    ).toHaveLength(1);
    expect(issue).toHaveBeenCalledTimes(1);
    expect(prisma.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ revokedAt: null }),
      }),
    );
  });
});
