import { NextRequest } from "next/server";
import { middleware } from "../middleware";

describe("authentication middleware", () => {
  const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

  afterEach(() => {
    if (originalApiUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
    }
  });

  it("allows the session provider to initialize on split API and web hosts", () => {
    process.env.NEXT_PUBLIC_API_URL = "https://journal-api.vllnx.com";
    const response = middleware(
      new NextRequest("https://journal.vllnx.com/admin/dashboard"),
    );
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("still redirects a same-host request without a refresh cookie", () => {
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:3001";
    const response = middleware(
      new NextRequest("http://localhost:3000/admin/dashboard"),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/login?redirect=");
  });

  it("allows same-host requests with a refresh cookie", () => {
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:3001";
    const response = middleware(
      new NextRequest("http://localhost:3000/admin/dashboard", {
        headers: { cookie: "jms_refresh=placeholder" },
      }),
    );
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });

  it("allows the public login route without a refresh cookie", () => {
    process.env.NEXT_PUBLIC_API_URL = "https://journal.vllnx.com/api";
    const response = middleware(
      new NextRequest("https://journal.vllnx.com/login"),
    );
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});
