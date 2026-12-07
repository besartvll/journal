import { apiFetch, authErrorMessage, ApiClientError } from "./api-client";

describe("api client", () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("maps browser network failures to a controlled message", async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(apiFetch("/auth/login", { method: "POST" })).rejects.toThrow(
      "Unable to connect to the journal server. Confirm that the backend is running on port 3001.",
    );
  });

  it("normalizes the configured API origin and adds the api prefix", async () => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await apiFetch("/auth/login", { method: "POST" });

    expect(global.fetch).toHaveBeenCalledWith(
      "http://localhost:3001/api/auth/login",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("maps invalid credentials to a user-safe login error", () => {
    expect(
      authErrorMessage(new ApiClientError("Invalid credentials", 401)),
    ).toBe("Email or password is incorrect.");
  });

  it("preserves the server's availability message instead of assuming every 503 is a database outage", () => {
    expect(
      authErrorMessage(
        new ApiClientError("Database connection could not be established", 503),
      ),
    ).toBe("Database connection could not be established");
    expect(
      authErrorMessage(
        new ApiClientError("Scheduled platform maintenance", 503),
      ),
    ).toBe("Scheduled platform maintenance");
  });
});
