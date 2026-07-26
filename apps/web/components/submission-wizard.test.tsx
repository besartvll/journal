import { renderToString } from "react-dom/server";
import { Button, Field } from "@jms/ui";
import { SubmissionWizard } from "./submission-wizard";

jest.mock("../lib/auth", () => ({
  useAuth: () => ({
    user: {
      firstName: "Arta",
      lastName: "Krasniqi",
      email: "author@example.org",
    },
    authFetch: jest.fn(() =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve([
            {
              id: "998c9497-4dd0-4349-a581-4f330fe26f9f",
              name: "Journal of Economy and its Applications",
              articleTypes: [
                {
                  id: "26182379-99fc-43fb-8d37-b76c92691ca4",
                  name: "Research Article",
                },
              ],
            },
          ]),
      }),
    ),
  }),
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

describe("SubmissionWizard UI integration", () => {
  it("renders the submission wizard with shared UI package components", () => {
    const html = renderToString(<SubmissionWizard />);

    expect(html).toContain("Article type");
    expect(html).toContain("Save draft");
    expect(html).toContain("Submit manuscript");
  });

  it("resolves shared UI exports from the package import", () => {
    const html = renderToString(
      <Field label="Shared field">
        <Button>Shared button</Button>
      </Field>,
    );

    expect(html).toContain("Shared field");
    expect(html).toContain("Shared button");
  });
});
