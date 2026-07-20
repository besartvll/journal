import { validateAuthorOrdering } from "@jms/shared";

describe("security and workflow invariants", () => {
  it("rejects duplicate corresponding authors", () => {
    expect(() =>
      validateAuthorOrdering([
        { email: "a@example.org", authorOrder: 1, isCorresponding: true },
        { email: "b@example.org", authorOrder: 2, isCorresponding: true },
      ]),
    ).toThrow("exactly one corresponding author");
  });

  it("rejects duplicate author emails", () => {
    expect(() =>
      validateAuthorOrdering([
        { email: "a@example.org", authorOrder: 1, isCorresponding: true },
        { email: "A@example.org", authorOrder: 2, isCorresponding: false },
      ]),
    ).toThrow("cannot appear twice");
  });

  it("rejects non-sequential author ordering", () => {
    expect(() =>
      validateAuthorOrdering([
        { email: "a@example.org", authorOrder: 1, isCorresponding: true },
        { email: "b@example.org", authorOrder: 3, isCorresponding: false },
      ]),
    ).toThrow("must be sequential");
  });
});
