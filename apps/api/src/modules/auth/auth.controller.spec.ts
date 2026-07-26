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
});
