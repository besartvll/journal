import { allowedOrigins, corsOrigin } from "./cors";

describe("CORS bootstrap configuration", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, NODE_ENV: "development" };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("allows the local web origin for credentialed requests", (done) => {
    const origin = corsOrigin(["http://localhost:3000"]);
    origin("http://localhost:3000", (error, allowed) => {
      expect(error).toBeNull();
      expect(allowed).toBe(true);
      done();
    });
  });

  it("rejects unexpected origins", (done) => {
    const origin = corsOrigin(["http://localhost:3000"]);
    origin("http://localhost:4999", (error) => {
      expect(error).toBeInstanceOf(Error);
      expect(error?.message).toBe("Origin not allowed by CORS");
      done();
    });
  });

  it("normalizes configured origins and includes localhost:3000 in development", () => {
    process.env.CORS_ORIGINS = "http://localhost:3000/";

    expect(allowedOrigins()).toEqual(["http://localhost:3000"]);
  });
});
