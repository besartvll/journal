import { renderToString } from "react-dom/server";
import { Button, Field } from "@jms/ui";
import { SubmissionWizard, validateFinalSubmission } from "./submission-wizard";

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

describe("final manuscript submission validation", () => {
  it("reports a missing abstract", () => {
    const errors = validateFinalSubmission(
      { ...validSubmission(), abstract: "" },
      requiredFiles,
    );

    expect(messageFor(errors, "abstract")).toBe("Abstract is required.");
  });

  it("reports a missing title", () => {
    const errors = validateFinalSubmission(
      { ...validSubmission(), title: "" },
      requiredFiles,
    );

    expect(messageFor(errors, "title")).toBe("Title is required.");
  });

  it("requires at least two JEL codes", () => {
    const errors = validateFinalSubmission(
      { ...validSubmission(), jelCodes: ["A10"] },
      requiredFiles,
    );

    expect(messageFor(errors, "jelCodes")).toBe("Select at least 2 JEL codes.");
  });

  it("requires the anonymous manuscript file", () => {
    const errors = validateFinalSubmission(validSubmission(), ["TITLE_PAGE"]);

    expect(messageFor(errors, "anonymousManuscript")).toBe(
      "Anonymous manuscript file is required.",
    );
  });

  it("reports every incomplete required declaration", () => {
    const errors = validateFinalSubmission(
      {
        ...validSubmission(),
        ethicalDeclarations: "",
        conflictOfInterest: "",
        dataAvailability: "",
        originalityConfirmed: false,
        notUnderReviewElsewhere: false,
      },
      requiredFiles,
    );

    expect(errors.filter((entry) => entry.step === 4)).toHaveLength(5);
    expect(messageFor(errors, "ethicalDeclarations")).toBe(
      "Ethical declarations are required.",
    );
    expect(messageFor(errors, "originalityConfirmed")).toBe(
      "Confirm that the manuscript is original and author-approved.",
    );
  });

  it("groups multiple errors by wizard step and orders the first invalid step", () => {
    const errors = validateFinalSubmission(
      {
        ...validSubmission(),
        abstract: "",
        correspondingInstitution: "",
        ethicalDeclarations: "",
      },
      [],
    );

    expect([...new Set(errors.map((entry) => entry.step))]).toEqual([
      1, 2, 3, 4,
    ]);
    expect(errors[0]).toMatchObject({ field: "abstract", step: 1 });
  });

  it("clears a field error after the value is corrected", () => {
    const invalid = { ...validSubmission(), abstract: "" };
    expect(
      messageFor(validateFinalSubmission(invalid, requiredFiles), "abstract"),
    ).toBe("Abstract is required.");

    const corrected = { ...invalid, abstract: "A".repeat(100) };
    expect(
      messageFor(validateFinalSubmission(corrected, requiredFiles), "abstract"),
    ).toBeUndefined();
  });
});

const requiredFiles = ["ANONYMOUS_MANUSCRIPT", "TITLE_PAGE"];

function validSubmission() {
  return {
    journalId: "998c9497-4dd0-4349-a581-4f330fe26f9f",
    articleTypeId: "26182379-99fc-43fb-8d37-b76c92691ca4",
    title: "A complete manuscript title",
    shortTitle: "Complete title",
    abstract: "A".repeat(100),
    keywords: "economics, journals",
    jelCodes: ["A10", "C38"],
    correspondingFirstName: "Arta",
    correspondingLastName: "Krasniqi",
    correspondingEmail: "author@example.org",
    correspondingInstitution: "University of Pristina",
    correspondingCountry: "Kosovo",
    correspondingOrcid: "0000-0002-1825-0097",
    coauthors: "",
    coverLetter: "",
    ethicalDeclarations: "Ethics approval was not required.",
    fundingInformation: "No funding.",
    conflictOfInterest: "No conflicts.",
    dataAvailability: "Data is available on request.",
    originalityConfirmed: true,
    notUnderReviewElsewhere: true,
  };
}

function messageFor(
  errors: ReturnType<typeof validateFinalSubmission>,
  field: string,
) {
  return errors.find((entry) => entry.field === field)?.message;
}
