import { ConflictException } from "@nestjs/common";
import JSZip = require("jszip");
import { StorageService } from "../../storage/storage.service";
import { ProductionDocumentService } from "./production-document.service";

describe("ProductionDocumentService", () => {
  let getObjectBuffer: jest.Mock;
  let service: ProductionDocumentService;

  beforeEach(() => {
    getObjectBuffer = jest.fn();

    const storage = {
      getObjectBuffer,
    } as unknown as StorageService;

    service = new ProductionDocumentService(storage);
  });

  async function createMinimalDocx() {
    const zip = new JSZip();

    zip.file(
      "[Content_Types].xml",
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="xml" ContentType="application/xml"/>',
        "</Types>",
      ].join(""),
    );

    zip.file(
      "word/document.xml",
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        "<w:body>",
        "<w:p><w:r><w:t>Introduction</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>References</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Reference A.</w:t></w:r></w:p>",
        "<w:sectPr/>",
        "</w:body>",
        "</w:document>",
      ].join(""),
    );

    return zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });
  }

  it("loads a valid accepted DOCX package", async () => {
    const buffer = await createMinimalDocx();
    getObjectBuffer.mockResolvedValue(buffer);

    const result = await service.loadSourceDocx({
      storagePath: "manuscripts/test/accepted.docx",
      originalFilename: "accepted.docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    expect(getObjectBuffer).toHaveBeenCalledWith(
      "manuscripts/test/accepted.docx",
    );
    expect(result.sourceBuffer).toEqual(buffer);
    expect(result.documentXml).toContain("<w:document");
    expect(result.documentXml).toContain("Introduction");
    expect(result.zip.file("word/document.xml")).not.toBeNull();
  });

  it("rejects a production source that is not DOCX", async () => {
    await expect(
      service.loadSourceDocx({
        storagePath: "manuscripts/test/accepted.pdf",
        originalFilename: "accepted.pdf",
        mimeType: "application/pdf",
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(getObjectBuffer).not.toHaveBeenCalled();
  });

  it("rejects a malformed DOCX package", async () => {
    getObjectBuffer.mockResolvedValue(
      Buffer.from("this is not a DOCX package"),
    );

    await expect(
      service.loadSourceDocx({
        storagePath: "manuscripts/test/accepted.docx",
        originalFilename: "accepted.docx",
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("rejects a ZIP package without the Word document parts", async () => {
    const zip = new JSZip();
    zip.file("example.txt", "not a Word document");

    const buffer = await zip.generateAsync({
      type: "nodebuffer",
    });

    getObjectBuffer.mockResolvedValue(buffer);

    await expect(
      service.loadSourceDocx({
        storagePath: "manuscripts/test/fake.docx",
        originalFilename: "fake.docx",
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("renders front matter from the frozen production package snapshot", () => {
    const xml = service.renderFrontMatterXml({
      schemaVersion: 1,
      manuscript: {
        title: "Digital Trade & Small Economy Growth",
        abstract: "Accepted <abstract> for production.",
        keywords: ["trade", "growth"],
        jelClassification: [
          {
            code: "F14",
            label: "Empirical Studies of Trade",
          },
          {
            code: "O11",
            label: "Economic Development",
          },
        ],
      },
      authors: [
        {
          authorOrder: 2,
          authorRole: "Co-author",
          isCorresponding: false,
          firstName: "Besnik",
          lastName: "Gashi",
          fullName: "Besnik Gashi",
          email: "besnik@example.org",
          affiliation: "University of Tirana",
          academicTitle: "Dr.",
          country: "Albania",
        },
        {
          authorOrder: 1,
          authorRole: "Corresponding Author",
          isCorresponding: true,
          firstName: "Arta",
          lastName: "Krasniqi",
          fullName: "Arta Krasniqi",
          email: "author@example.org",
          affiliation: "University of Pristina",
          academicTitle: "Associate Professor",
          address: "Faculty of Economics, Pristina",
          country: "Kosovo",
          orcid: "0000-0001-0000-0001",
        },
      ],
      correspondingAuthor: null,
    });

    expect(xml).toContain(
      "Digital Trade &amp; Small Economy Growth",
    );

    expect(
      xml.indexOf("Arta Krasniqi"),
    ).toBeLessThan(
      xml.indexOf("Besnik Gashi"),
    );

    expect(xml).toContain("Associate Professor");
    expect(xml).toContain("University of Pristina");
    expect(xml).toContain(
      "Faculty of Economics, Pristina",
    );
    expect(xml).toContain("author@example.org");
    expect(xml).not.toContain("ORCID:");
    expect(xml).toContain("Corresponding author");
    expect(xml).toContain(
      "Accepted &lt;abstract&gt; for production.",
    );
    expect(xml).toContain("Keywords");
    expect(xml).toContain("trade; growth");
    expect(xml).toContain("JEL Classification");
    expect(xml).toContain("F14; O11");
  });

  it("rejects front matter generation without required metadata", () => {
    expect(() =>
      service.renderFrontMatterXml({
        schemaVersion: 1,
        manuscript: {
          title: "",
          abstract: "Abstract",
          keywords: [],
          jelClassification: [],
        },
        authors: [
          {
            authorOrder: 1,
            isCorresponding: true,
            firstName: "Arta",
            lastName: "Krasniqi",
            fullName: "Arta Krasniqi",
            email: "author@example.org",
          },
        ],
      }),
    ).toThrow(ConflictException);
  });

  it("inserts front matter after w:body and preserves the existing manuscript body", async () => {
    const zip = new JSZip();

    zip.file(
      "[Content_Types].xml",
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="xml" ContentType="application/xml"/>',
        "</Types>",
      ].join(""),
    );

    const originalBodyXml = [
      '<w:p><w:r><w:t>Introduction</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>Existing manuscript body</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>References</w:t></w:r></w:p>',
      '<w:p><w:r><w:t>Reference A.</w:t></w:r></w:p>',
      "<w:sectPr/>",
    ].join("");

    zip.file(
      "word/document.xml",
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        "<w:body>",
        originalBodyXml,
        "</w:body>",
        "</w:document>",
      ].join(""),
    );

    zip.file(
      "word/preserved-part.xml",
      "<preserved>unchanged</preserved>",
    );

    const sourceBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });

    getObjectBuffer.mockResolvedValue(sourceBuffer);

    const resultBuffer =
      await service.buildWorkingDocxBuffer(
        {
          storagePath:
            "manuscripts/test/accepted.docx",
          originalFilename: "accepted.docx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        },
        {
          schemaVersion: 1,
          manuscript: {
            title: "Production Article Title",
            abstract:
              "Accepted abstract for production.",
            keywords: ["trade", "growth"],
            jelClassification: [
              {
                code: "F14",
                label: "Empirical Studies of Trade",
              },
            ],
          },
          authors: [
            {
              authorOrder: 1,
              authorRole: "Corresponding Author",
              isCorresponding: true,
              firstName: "Arta",
              lastName: "Krasniqi",
              fullName: "Arta Krasniqi",
              email: "author@example.org",
              affiliation:
                "University of Pristina",
              country: "Kosovo",
            },
          ],
          correspondingAuthor: null,
        },
      );

    const resultZip =
      await JSZip.loadAsync(resultBuffer);

    const resultDocumentPart =
      resultZip.file("word/document.xml");

    expect(resultDocumentPart).not.toBeNull();

    const resultXml =
      await resultDocumentPart!.async("string");

    expect(resultXml).toContain(
      "Production Article Title",
    );
    expect(resultXml).toContain(
      "Accepted abstract for production.",
    );
    expect(resultXml).toContain(
      "Arta Krasniqi",
    );

    const frontMatterIndex =
      resultXml.indexOf(
        "Production Article Title",
      );

    const introductionIndex =
      resultXml.indexOf("Introduction");

    expect(frontMatterIndex).toBeGreaterThan(-1);
    expect(introductionIndex).toBeGreaterThan(-1);
    expect(frontMatterIndex).toBeLessThan(
      introductionIndex,
    );

    expect(resultXml).toContain("Introduction");
    expect(resultXml).toContain("Existing manuscript body");
    expect(resultXml).toContain("References");
    expect(resultXml).toContain("Reference A.");
    expect(resultXml).toContain("<w:sectPr>");
    expect(resultXml).toContain("<w:headerReference");
    expect(resultXml).toContain(
      '<w:pgSz w:w="11906" w:h="16838"/>',
    );
    expect(resultXml).toContain(
      '<w:pgMar w:top="1417" w:right="1417" w:bottom="1417" w:left="1417" w:header="567" w:footer="567" w:gutter="0"/>',
    );

    expect(
      (
        resultXml.match(
          /<w:sectPr\b/g,
        ) ?? []
      ).length,
    ).toBe(1);

    const preservedPart =
      resultZip.file(
        "word/preserved-part.xml",
      );

    expect(preservedPart).not.toBeNull();

    expect(
      await preservedPart!.async("string"),
    ).toBe(
      "<preserved>unchanged</preserved>",
    );
  });

  it("returns a valid DOCX package after front matter insertion", async () => {
    const sourceBuffer =
      await createMinimalDocx();

    getObjectBuffer.mockResolvedValue(
      sourceBuffer,
    );

    const resultBuffer =
      await service.buildWorkingDocxBuffer(
        {
          storagePath:
            "manuscripts/test/accepted.docx",
          originalFilename:
            "accepted.docx",
        },
        {
          schemaVersion: 1,
          manuscript: {
            title: "Working DOCX Test",
            abstract: "Accepted abstract.",
            keywords: [],
            jelClassification: [],
          },
          authors: [
            {
              authorOrder: 1,
              isCorresponding: true,
              firstName: "Arta",
              lastName: "Krasniqi",
              fullName: "Arta Krasniqi",
              email: "author@example.org",
            },
          ],
        },
      );

    expect(Buffer.isBuffer(resultBuffer)).toBe(
      true,
    );

    const resultZip =
      await JSZip.loadAsync(resultBuffer);

    expect(
      resultZip.file("[Content_Types].xml"),
    ).not.toBeNull();

    expect(
      resultZip.file("word/document.xml"),
    ).not.toBeNull();
  });

  it("removes the old manuscript front matter and preserves the document from Introduction onward", async () => {
    const zip = new JSZip();

    zip.file(
      "[Content_Types].xml",
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="xml" ContentType="application/xml"/>',
        "</Types>",
      ].join(""),
    );

    zip.file(
      "word/document.xml",
      [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        "<w:body>",
        "<w:p><w:r><w:t>Old Author Name</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>OLD MANUSCRIPT TITLE</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Abstract</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Old abstract text.</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Keywords: old; metadata</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>1. Introduction</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>First scientific paragraph.</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>References</w:t></w:r></w:p>",
        "<w:sectPr/>",
        "</w:body>",
        "</w:document>",
      ].join(""),
    );

    const sourceBuffer = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });

    getObjectBuffer.mockResolvedValue(
      sourceBuffer,
    );

    const resultBuffer =
      await service.buildWorkingDocxBuffer(
        {
          storagePath:
            "manuscripts/test/accepted.docx",
          originalFilename:
            "accepted.docx",
        },
        {
          schemaVersion: 1,
          manuscript: {
            title: "Official Production Title",
            abstract:
              "Official accepted abstract.",
            keywords: ["official", "keywords"],
            jelClassification: [
              {
                code: "F14",
                label: "Trade",
              },
            ],
          },
          authors: [
            {
              authorOrder: 1,
              isCorresponding: true,
              firstName: "Arta",
              lastName: "Krasniqi",
              fullName: "Arta Krasniqi",
              email: "author@example.org",
            },
          ],
        },
      );

    const resultZip =
      await JSZip.loadAsync(resultBuffer);

    const documentPart =
      resultZip.file("word/document.xml");

    expect(documentPart).not.toBeNull();

    const xml =
      await documentPart!.async("string");

    expect(xml).toContain(
      "Official Production Title",
    );

    expect(xml).toContain(
      "Official accepted abstract.",
    );

    expect(xml).not.toContain(
      "Old Author Name",
    );

    expect(xml).not.toContain(
      "OLD MANUSCRIPT TITLE",
    );

    expect(xml).not.toContain(
      "Old abstract text.",
    );

    expect(xml).not.toContain(
      "Keywords: old; metadata",
    );

    expect(xml).toContain(
      "1. Introduction",
    );

    expect(xml).toContain(
      "First scientific paragraph.",
    );

    expect(xml).toContain(
      "References",
    );

    expect(xml).toContain(
      "<w:sectPr>",
    );

    expect(xml).toContain(
      "<w:headerReference",
    );

    expect(
      xml.indexOf("Official Production Title"),
    ).toBeLessThan(
      xml.indexOf("1. Introduction"),
    );
  });

  it("rejects Working DOCX generation when no Introduction heading can be identified", async () => {
    const zip = new JSZip();

    zip.file(
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    );

    zip.file(
      "word/document.xml",
      [
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        "<w:body>",
        "<w:p><w:r><w:t>Old title</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Some body text</w:t></w:r></w:p>",
        "<w:sectPr/>",
        "</w:body>",
        "</w:document>",
      ].join(""),
    );

    getObjectBuffer.mockResolvedValue(
      await zip.generateAsync({
        type: "nodebuffer",
      }),
    );

    await expect(
      service.buildWorkingDocxBuffer(
        {
          storagePath:
            "manuscripts/test/no-introduction.docx",
          originalFilename:
            "no-introduction.docx",
        },
        {
          schemaVersion: 1,
          manuscript: {
            title: "Production Title",
            abstract: "Accepted abstract.",
            keywords: [],
            jelClassification: [],
          },
          authors: [
            {
              authorOrder: 1,
              isCorresponding: true,
              firstName: "Arta",
              lastName: "Krasniqi",
              fullName: "Arta Krasniqi",
              email: "author@example.org",
            },
          ],
        },
      ),
    ).rejects.toThrow(
      "The accepted production source does not contain a recognizable Introduction heading",
    );
  });

  it("renders production end matter from frozen declarations and author contributions", () => {
    const xml = service.renderEndMatterXml({
      schemaVersion: 1,
      manuscript: {
        title: "Production Title",
        abstract: "Accepted abstract.",
        keywords: [],
        jelClassification: [],
      },
      authors: [
        {
          authorOrder: 2,
          isCorresponding: false,
          firstName: "Besnik",
          lastName: "Gashi",
          fullName: "Besnik Gashi",
          email: "besnik@example.org",
          contributionStatement:
            "Validation and writing - review and editing.",
        },
        {
          authorOrder: 1,
          isCorresponding: true,
          firstName: "Arta",
          lastName: "Krasniqi",
          fullName: "Arta Krasniqi",
          email: "author@example.org",
          contributionStatement:
            "Conceptualization and methodology.",
        },
      ],
      declarations: {
        fundingInformation:
          "This research received no external funding.",
        conflictOfInterest:
          "The authors declare no conflict of interest.",
        dataAvailability:
          "Data are available from the corresponding author upon reasonable request.",
        ethicalDeclarations:
          "The study followed applicable ethical requirements.",
      },
    });

    expect(xml).toContain("Funding");
    expect(xml).toContain(
      "This research received no external funding.",
    );

    expect(xml).toContain("Conflict of Interest");
    expect(xml).toContain(
      "The authors declare no conflict of interest.",
    );

    expect(xml).toContain("Data Availability Statement");
    expect(xml).toContain(
      "Data are available from the corresponding author upon reasonable request.",
    );

    expect(xml).toContain("Ethics Statement");
    expect(xml).toContain(
      "The study followed applicable ethical requirements.",
    );

    expect(xml).toContain("Author Contributions");

    expect(
      xml.indexOf("Arta Krasniqi"),
    ).toBeLessThan(
      xml.indexOf("Besnik Gashi"),
    );

    expect(xml).toContain(
      "Conceptualization and methodology.",
    );

    expect(xml).toContain(
      "Validation and writing - review and editing.",
    );
  });

  it("omits empty production end matter fields instead of inventing content", () => {
    const xml = service.renderEndMatterXml({
      schemaVersion: 1,
      manuscript: {
        title: "Production Title",
        abstract: "Accepted abstract.",
        keywords: [],
        jelClassification: [],
      },
      authors: [
        {
          authorOrder: 1,
          isCorresponding: true,
          firstName: "Arta",
          lastName: "Krasniqi",
          fullName: "Arta Krasniqi",
          email: "author@example.org",
          contributionStatement: null,
        },
      ],
      declarations: {
        fundingInformation: null,
        conflictOfInterest: null,
        dataAvailability: null,
        ethicalDeclarations: null,
      },
    });

    expect(xml).toContain("Funding");
    expect(xml).toContain("Conflict of Interest");
    expect(xml).toContain("Data Availability Statement");
    expect(xml).toContain("Ethics Statement");
    expect(xml).toContain("Author Contributions");
    expect(xml).toContain("Not provided.");
  });

  it("inserts JEA declarations before the References section", async () => {
    const zip = new JSZip();

    zip.file(
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    );

    zip.file(
      "word/document.xml",
      [
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        "<w:body>",
        "<w:p><w:r><w:t>Old title</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Introduction</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Scientific body.</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>List of references</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Reference A.</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Reference B.</w:t></w:r></w:p>",
        "<w:sectPr/>",
        "</w:body>",
        "</w:document>",
      ].join(""),
    );

    getObjectBuffer.mockResolvedValue(
      await zip.generateAsync({
        type: "nodebuffer",
      }),
    );

    const resultBuffer =
      await service.buildWorkingDocxBuffer(
        {
          storagePath:
            "manuscripts/test/accepted.docx",
          originalFilename:
            "accepted.docx",
        },
        {
          schemaVersion: 1,
          manuscript: {
            title: "Official Production Title",
            abstract: "Accepted abstract.",
            keywords: ["trade"],
            jelClassification: [
              {
                code: "F14",
                label: "Trade",
              },
            ],
          },
          authors: [
            {
              authorOrder: 1,
              isCorresponding: true,
              firstName: "Arta",
              lastName: "Krasniqi",
              fullName: "Arta Krasniqi",
              email: "author@example.org",
              contributionStatement:
                "Conceptualization and methodology.",
            },
          ],
          declarations: {
            fundingInformation:
              "No external funding.",
            conflictOfInterest:
              "No conflict of interest.",
            dataAvailability:
              "Data available on request.",
            ethicalDeclarations:
              "Applicable ethical requirements were followed.",
          },
        },
      );

    const resultZip =
      await JSZip.loadAsync(resultBuffer);

    const documentPart =
      resultZip.file("word/document.xml");

    expect(documentPart).not.toBeNull();

    const xml =
      await documentPart!.async("string");

    expect(xml).toContain(
      "List of references",
    );

    expect(xml).toContain(
      "Reference B.",
    );

    expect(xml).toContain(
      "Funding",
    );

    expect(xml).toContain(
      "Author Contributions",
    );

    expect(
      xml.indexOf("Declarations"),
    ).toBeLessThan(
      xml.indexOf("List of references"),
    );

    expect(
      xml.indexOf("Data Availability Statement"),
    ).toBeLessThan(
      xml.indexOf("List of references"),
    );

    expect(
      xml.indexOf("Funding information"),
    ).toBeLessThan(
      xml.indexOf("<w:sectPr>"),
    );

    expect(
      (
        xml.match(/<w:sectPr\b/g) ?? []
      ).length,
    ).toBe(1);
  });

  it("accepts a standard References heading", async () => {
    const zip = new JSZip();

    zip.file(
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    );

    zip.file(
      "word/document.xml",
      [
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        "<w:body>",
        "<w:p><w:r><w:t>Old title</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>1. Introduction</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Main text.</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>References</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Reference A.</w:t></w:r></w:p>",
        "<w:sectPr/>",
        "</w:body>",
        "</w:document>",
      ].join(""),
    );

    getObjectBuffer.mockResolvedValue(
      await zip.generateAsync({
        type: "nodebuffer",
      }),
    );

    await expect(
      service.buildWorkingDocxBuffer(
        {
          storagePath:
            "manuscripts/test/references.docx",
          originalFilename:
            "references.docx",
        },
        {
          schemaVersion: 1,
          manuscript: {
            title: "Title",
            abstract: "Abstract.",
            keywords: [],
            jelClassification: [],
          },
          authors: [
            {
              authorOrder: 1,
              isCorresponding: true,
              firstName: "Arta",
              lastName: "Krasniqi",
              fullName: "Arta Krasniqi",
              email: "author@example.org",
            },
          ],
        },
      ),
    ).resolves.toBeInstanceOf(Buffer);
  });

  it("rejects Working DOCX generation without a recognizable bibliography heading", async () => {
    const zip = new JSZip();

    zip.file(
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>',
    );

    zip.file(
      "word/document.xml",
      [
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">',
        "<w:body>",
        "<w:p><w:r><w:t>Old title</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Introduction</w:t></w:r></w:p>",
        "<w:p><w:r><w:t>Main text.</w:t></w:r></w:p>",
        "<w:sectPr/>",
        "</w:body>",
        "</w:document>",
      ].join(""),
    );

    getObjectBuffer.mockResolvedValue(
      await zip.generateAsync({
        type: "nodebuffer",
      }),
    );

    await expect(
      service.buildWorkingDocxBuffer(
        {
          storagePath:
            "manuscripts/test/no-references.docx",
          originalFilename:
            "no-references.docx",
        },
        {
          schemaVersion: 1,
          manuscript: {
            title: "Title",
            abstract: "Abstract.",
            keywords: [],
            jelClassification: [],
          },
          authors: [
            {
              authorOrder: 1,
              isCorresponding: true,
              firstName: "Arta",
              lastName: "Krasniqi",
              fullName: "Arta Krasniqi",
              email: "author@example.org",
            },
          ],
        },
      ),
    ).rejects.toThrow(
      "The accepted production source does not contain a recognizable References heading",
    );
  });
});
