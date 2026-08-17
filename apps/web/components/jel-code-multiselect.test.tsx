import { renderToString } from "react-dom/server";
import {
  addJelSelection,
  filterJelCodes,
  JelCodeMultiselect,
  type JelCodeOption,
} from "./jel-code-multiselect";

const options: JelCodeOption[] = [
  { code: "A", label: "General Economics", level: 1, parentCode: null },
  { code: "A1", label: "General Economics", level: 2, parentCode: "A" },
  { code: "A10", label: "General", level: 3, parentCode: "A1" },
  {
    code: "C38",
    label: "Classification Methods",
    level: 3,
    parentCode: "C3",
  },
  { code: "F30", label: "International Finance", level: 3, parentCode: "F3" },
];

describe("JelCodeMultiselect", () => {
  it("renders selected codes with descriptions, removal controls, and count", () => {
    const html = renderToString(
      <JelCodeMultiselect
        options={options}
        selected={["A10", "C38"]}
        onChange={jest.fn()}
        error="Select at least two JEL codes."
      />,
    );

    expect(html).toContain("A10");
    expect(html).toContain("Classification Methods");
    expect(html).toContain("Remove C38");
    expect(html.replaceAll("<!-- -->", "")).toContain("2 of 5 selected");
    expect(html).toContain("Select at least two JEL codes.");
  });

  it("searches only selectable level 3 codes by code or label", () => {
    expect(filterJelCodes(options, "classification", [])).toEqual([
      expect.objectContaining({ code: "C38", level: 3 }),
    ]);
    expect(
      filterJelCodes(options, "A", []).map((option) => option.code),
    ).toEqual(["A10", "C38", "F30"]);
  });

  it("prevents duplicates and selections beyond five", () => {
    expect(addJelSelection(["A10"], "A10")).toEqual(["A10"]);
    const full = ["A10", "B21", "C38", "D10", "E10"];
    expect(addJelSelection(full, "F30")).toBe(full);
  });
});
