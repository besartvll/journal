jest.mock("./auth.service", () => ({
  AuthService: class MockAuthService {},
}));

import { AuthController } from "./auth.controller";

const session = {
  accessToken: "access",
  refreshToken: "refresh",
  rememberMe: true,
  expiresIn: "15m",
  redirectTo: "/admin/dashboard",
  user: {
    id: "user-id",
    email: "admin@example.org",
    fullName: "System Administrator",
    active: true,
    emailVerified: true,
    roles: ["System Administrator"],
    primaryRole: "System Administrator",
    journalIds: [],
    permissions: ["users.view"],
    redirectTo: "/admin/dashboard",
  },
};

describe("AuthController", () => {
  it("sets a persistent HttpOnly refresh cookie when remember me is enabled", async () => {
    const auth = { login: jest.fn().mockResolvedValue(session) };
    const controller = new AuthController(auth as never);
    const response = { cookie: jest.fn() };

    const body = await controller.login(
      {
        email: "admin@example.org",
        password: "ChangeMe123!",
        rememberMe: true,
      },
      response as never,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      "jms_refresh",
      "refresh",
      expect.objectContaining({
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: "/",
        maxAge: expect.any(Number),
      }),
    );
    expect(body).not.toHaveProperty("refreshToken");
  });

  it("sets a browser-session refresh cookie when remember me is disabled", async () => {
    const auth = { login: jest.fn().mockResolvedValue(session) };
    const controller = new AuthController(auth as never);
    const response = { cookie: jest.fn() };

    await controller.login(
      {
        email: "admin@example.org",
        password: "ChangeMe123!",
        rememberMe: false,
      },
      response as never,
    );

    expect(response.cookie.mock.calls[0][2]).not.toHaveProperty("maxAge");
  });

  it("clears a stale refresh cookie when refresh is rejected", async () => {
    const auth = { refresh: jest.fn().mockRejectedValue(new Error("stale")) };
    const controller = new AuthController(auth as never);
    const response = { clearCookie: jest.fn() };

    await expect(
      controller.refresh(
        {},
        { headers: { cookie: "jms_refresh=stale-token" } } as never,
        response as never,
      ),
    ).rejects.toThrow("stale");
    expect(response.clearCookie).toHaveBeenCalledWith(
      "jms_refresh",
      expect.objectContaining({ httpOnly: true, path: "/" }),
    );
  });

  it("clears the cookie on idempotent logout without an access token", async () => {
    const auth = { logout: jest.fn().mockResolvedValue({ ok: true }) };
    const controller = new AuthController(auth as never);
    const response = { clearCookie: jest.fn() };

    await expect(
      controller.logout(
        {},
        { headers: { cookie: "jms_refresh=expired-token" } } as never,
        response as never,
      ),
    ).resolves.toEqual({ ok: true });
    expect(auth.logout).toHaveBeenCalledWith("expired-token");
    expect(response.clearCookie).toHaveBeenCalled();
  });
});
