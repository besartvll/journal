import { renderToString } from "react-dom/server";
import { Button, Field } from "@jms/ui";
import { SubmissionWizard } from "./submission-wizard";

describe("SubmissionWizard UI integration", () => {
  it("renders the submission wizard with shared UI package components", () => {
    const html = renderToString(<SubmissionWizard />);

    expect(html).toContain("Article type");
    expect(html).toContain("Manuscript title");
    expect(html).toContain("Final submission");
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
