import {
  ConflictException,
  Injectable,
} from "@nestjs/common";
import JSZip = require("jszip");
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { StorageService } from "../../storage/storage.service";

export type ProductionDocumentSource = {
  storagePath: string;
  originalFilename: string;
  mimeType?: string | null;
};

export type LoadedProductionDocx = {
  sourceBuffer: Buffer;
  zip: JSZip;
  documentXml: string;
};

export type ProductionPackageAuthor = {
  authorOrder: number;
  authorRole?: string | null;
  isCorresponding: boolean;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  affiliation?: string | null;
  institution?: string | null;
  academicTitle?: string | null;
  address?: string | null;
  country?: string | null;
  orcid?: string | null;
  contributionStatement?: string | null;
};

export type ProductionPackageSnapshot = {
  schemaVersion: number;
  manuscript: {
    title: string;
    abstract: string;
    keywords: string[];
    jelClassification: Array<{
      code: string;
      label?: string | null;
    }>;
  };
  authors: ProductionPackageAuthor[];
  correspondingAuthor?: ProductionPackageAuthor | null;
  editorialHistory?: {
    receivedAt?: string | null;
    revisionCount?: number | null;
    acceptedAt?: string | null;
    publishedAt?: string | null;
  };
  declarations?: {
    ethicalDeclarations?: string | null;
    fundingInformation?: string | null;
    conflictOfInterest?: string | null;
    dataAvailability?: string | null;
  };
};

@Injectable()
export class ProductionDocumentService {
  constructor(private readonly storage: StorageService) {}

  async loadSourceDocx(
    source: ProductionDocumentSource,
  ): Promise<LoadedProductionDocx> {
    const filename = source.originalFilename.trim().toLowerCase();

    if (!filename.endsWith(".docx")) {
      throw new ConflictException(
        "Production Working DOCX can only be generated from an accepted DOCX source file",
      );
    }

    const sourceBuffer = await this.storage.getObjectBuffer(
      source.storagePath,
    );

    let zip: JSZip;

    try {
      zip = await JSZip.loadAsync(sourceBuffer);
    } catch {
      throw new ConflictException(
        "The accepted production source is not a valid DOCX package",
      );
    }

    const contentTypesPart = zip.file("[Content_Types].xml");
    const documentPart = zip.file("word/document.xml");

    if (!contentTypesPart || !documentPart) {
      throw new ConflictException(
        "The accepted production source is missing required DOCX package parts",
      );
    }

    const documentXml = await documentPart.async("string");

    if (
      !documentXml.includes("<w:document") ||
      !documentXml.includes("<w:body")
    ) {
      throw new ConflictException(
        "The accepted production source contains an invalid Word document body",
      );
    }

    return {
      sourceBuffer,
      zip,
      documentXml,
    };
  }

  renderFrontMatterXml(
    snapshot: ProductionPackageSnapshot,
  ): string {
    const title =
      snapshot.manuscript.title?.trim();

    const abstract =
      snapshot.manuscript.abstract?.trim();

    if (!title) {
      throw new ConflictException(
        "Production front matter requires a manuscript title",
      );
    }

    if (!abstract) {
      throw new ConflictException(
        "Production front matter requires an abstract",
      );
    }

    if (
      !Array.isArray(snapshot.authors) ||
      snapshot.authors.length === 0
    ) {
      throw new ConflictException(
        "Production front matter requires at least one author",
      );
    }

    const authors =
      [...snapshot.authors].sort(
        (left, right) =>
          left.authorOrder - right.authorOrder,
      );

    const correspondingAuthor =
      snapshot.correspondingAuthor ??
      authors.find(
        (author) => author.isCorresponding,
      ) ??
      null;

    const paragraphs: string[] = [];

    paragraphs.push(
      wordParagraph(
        title,
        {
          bold: true,
          sizeHalfPoints: 32,
          align: "center",
        },
      ),
    );

    type AffiliationGroup = {
      number: number;
      key: string;
      affiliation: string;
      address: string | null;
      country: string | null;
    };

    const affiliationGroups: AffiliationGroup[] = [];

    const authorAffiliationNumbers =
      new Map<number, number>();

    for (const author of authors) {
      const affiliation =
        author.affiliation?.trim() ||
        author.institution?.trim() ||
        "Not provided";

      const normalizedKey =
        affiliation
          .trim()
          .toLocaleLowerCase();

      let group =
        affiliationGroups.find(
          (item) =>
            item.key === normalizedKey,
        );

      if (!group) {
        group = {
          number:
            affiliationGroups.length + 1,
          key: normalizedKey,
          affiliation,
          address:
            author.address?.trim() || null,
          country:
            author.country?.trim() || null,
        };

        affiliationGroups.push(group);
      }

      authorAffiliationNumbers.set(
        author.authorOrder,
        group.number,
      );
    }

    paragraphs.push(
      wordFrontMatterAuthorsWithAffiliations(
        authors.map(
          (author) => ({
            fullName:
              (
                author.academicTitle?.trim()
                  ? author.academicTitle.trim() +
                    " "
                  : ""
              ) +
              author.fullName.trim(),
            affiliationNumber:
              authorAffiliationNumbers.get(
                author.authorOrder,
              )!,
            isCorresponding:
              correspondingAuthor
                ? author.authorOrder ===
                  correspondingAuthor.authorOrder
                : false,
          }),
        ),
      ),
    );

    // One blank line between authors and affiliations.
    paragraphs.push(
      wordParagraph(""),
    );

    for (
      const group of affiliationGroups
    ) {
      const details = [
        group.affiliation,
        group.address,
        group.country,
      ].filter(
        (value): value is string =>
          Boolean(value),
      );

      paragraphs.push(
        wordFrontMatterAffiliationParagraph(
          group.number,
          details.join("; "),
        ),
      );
    }

    if (correspondingAuthor) {
      paragraphs.push(
        wordParagraph(""),
      );

      paragraphs.push(
        wordFrontMatterCorrespondingParagraph(
          "Corresponding author",
          (
            correspondingAuthor.academicTitle?.trim()
              ? correspondingAuthor.academicTitle.trim() +
                " "
              : ""
          ) +
          correspondingAuthor.fullName.trim() +
            (
              correspondingAuthor.email?.trim()
                ? " (" +
                  correspondingAuthor.email.trim() +
                  ")"
                : ""
            ),
        ),
      );
    }

    paragraphs.push(
      wordParagraph(""),
    );

    paragraphs.push(
      wordFrontMatterLabelParagraph(
        "Abstract",
        abstract,
      ),
    );

    if (
      Array.isArray(
        snapshot.manuscript.keywords,
      ) &&
      snapshot.manuscript.keywords.length > 0
    ) {
      paragraphs.push(
        wordFrontMatterLabelParagraph(
          "Keywords",
          snapshot.manuscript.keywords
            .map(
              (keyword) =>
                keyword.trim(),
            )
            .filter(Boolean)
            .join("; "),
        ),
      );
    }

    if (
      Array.isArray(
        snapshot.manuscript.jelClassification,
      ) &&
      snapshot.manuscript.jelClassification.length > 0
    ) {
      paragraphs.push(
        wordFrontMatterLabelParagraph(
          "JEL Classification",
          snapshot.manuscript.jelClassification
            .map(
              (item) =>
                item.code.trim(),
            )
            .filter(Boolean)
            .join("; "),
        ),
      );
    }

    const editorialHistory =
      snapshot.editorialHistory;

    const historyParts: string[] = [];

    const received =
      formatEditorialDate(
        editorialHistory?.receivedAt,
      );

    const accepted =
      formatEditorialDate(
        editorialHistory?.acceptedAt,
      );

    const published =
      formatEditorialDate(
        editorialHistory?.publishedAt,
      );

    if (received) {
      historyParts.push(
        "Received: " + received,
      );
    }

    if (
      typeof editorialHistory?.revisionCount ===
        "number" &&
      Number.isFinite(
        editorialHistory.revisionCount,
      )
    ) {
      historyParts.push(
        "Revisions: " +
          Math.max(
            0,
            Math.trunc(
              editorialHistory.revisionCount,
            ),
          ),
      );
    }

    if (accepted) {
      historyParts.push(
        "Accepted: " + accepted,
      );
    }

    if (published) {
      historyParts.push(
        "Published: " + published,
      );
    }

    if (historyParts.length > 0) {
      paragraphs.push(
        wordParagraph(""),
      );

      paragraphs.push(
        wordFrontMatterLabelParagraph(
          "Editorial history",
          historyParts.join(" | "),
        ),
      );
    }

    paragraphs.push(
      wordFrontMatterPageBreak(),
    );

    return paragraphs.join("");
  }


  renderEndMatterXml(
    snapshot: ProductionPackageSnapshot,
  ): string {
    const declarations =
      snapshot.declarations;

    const paragraphs: string[] = [];

    paragraphs.push(
      wordHeadingParagraph(
        "Declarations",
        1,
      ),
    );

    paragraphs.push(
      wordHeadingParagraph(
        "Author Contributions",
        2,
      ),
    );

    const authors =
      [...snapshot.authors].sort(
        (left, right) =>
          left.authorOrder -
          right.authorOrder,
      );

    const contributionAuthors =
      authors.filter(
        (author) =>
          Boolean(
            author
              .contributionStatement
              ?.trim(),
          ),
      );

    if (
      contributionAuthors.length === 0
    ) {
      paragraphs.push(
        wordParagraph(
          "Not provided.",
        ),
      );
    } else {
      for (
        const author of
        contributionAuthors
      ) {
        paragraphs.push(
          wordParagraph(
            author.fullName.trim() +
              ": " +
              author
                .contributionStatement!
                .trim(),
          ),
        );
      }
    }

    paragraphs.push(
      wordHeadingParagraph(
        "Funding",
        2,
      ),
    );

    paragraphs.push(
      wordParagraph(
        declarations
          ?.fundingInformation
          ?.trim() ||
          "Not provided.",
      ),
    );

    paragraphs.push(
      wordHeadingParagraph(
        "Conflict of Interest",
        2,
      ),
    );

    paragraphs.push(
      wordParagraph(
        declarations
          ?.conflictOfInterest
          ?.trim() ||
          "Not provided.",
      ),
    );

    paragraphs.push(
      wordHeadingParagraph(
        "Ethics Statement",
        2,
      ),
    );

    paragraphs.push(
      wordParagraph(
        declarations
          ?.ethicalDeclarations
          ?.trim() ||
          "Not provided.",
      ),
    );

    paragraphs.push(
      wordHeadingParagraph(
        "Data Availability Statement",
        2,
      ),
    );

    paragraphs.push(
      wordParagraph(
        declarations
          ?.dataAvailability
          ?.trim() ||
          "Not provided.",
      ),
    );

    paragraphs.push(
      wordParagraph(""),
    );

    return paragraphs.join("");
  }

  async buildWorkingDocxBuffer(
    source: ProductionDocumentSource,
    snapshot: ProductionPackageSnapshot,
    doi?: string | null,
  ): Promise<Buffer> {
    const loaded = await this.loadSourceDocx(source);
    const frontMatterXml =
      this.renderFrontMatterXml(snapshot);

    const bodyMatch =
      /<w:body\b[^>]*>/.exec(loaded.documentXml);

    if (
      !bodyMatch ||
      bodyMatch.index === undefined
    ) {
      throw new ConflictException(
        "The accepted production source does not contain a valid Word document body",
      );
    }

    const insertionIndex =
      bodyMatch.index + bodyMatch[0].length;

    const bodyCloseIndex =
      loaded.documentXml.lastIndexOf("</w:body>");

    if (bodyCloseIndex < insertionIndex) {
      throw new ConflictException(
        "The accepted production source contains an invalid Word document body boundary",
      );
    }

    const sourceBodyXml =
      loaded.documentXml.slice(
        insertionIndex,
        bodyCloseIndex,
      );

    const introductionIndex =
      findIntroductionParagraphIndex(sourceBodyXml);

    if (introductionIndex < 0) {
      throw new ConflictException(
        "The accepted production source does not contain a recognizable Introduction heading",
      );
    }

    const manuscriptBodyXml =
      sourceBodyXml.slice(introductionIndex);

    if (!hasReferencesHeading(manuscriptBodyXml)) {
      throw new ConflictException(
        "The accepted production source does not contain a recognizable References heading",
      );
    }

    const declarationsXml =
      this.renderEndMatterXml(snapshot);

    const bodyWithDeclarations =
      insertBeforeReferencesHeading(
        manuscriptBodyXml,
        declarationsXml,
      );

    const updatedDocumentXml =
      loaded.documentXml.slice(0, insertionIndex) +
      frontMatterXml +
      bodyWithDeclarations +
      "</w:body>" +
      loaded.documentXml.slice(
        bodyCloseIndex + "</w:body>".length,
      );

    const jeaLogoBuffer =
      readFileSync(
        join(
          __dirname,
          "../../assets/branding/JEA_primary_horizontal_RGB_600dpi.png",
        ),
      );

    const relationshipResult =
      await ensureJeaHeaderRelationship(
        loaded.zip,
      );

    const footerRelationshipResult =
      await ensureJeaFooterRelationship(
        loaded.zip,
      );

    const documentWithRelationshipNamespace =
      ensureRelationshipNamespace(
        updatedDocumentXml,
      );

    const documentWithJeaLayout =
      applyJeaPageLayout(
        documentWithRelationshipNamespace,
        relationshipResult.relationshipId,
        footerRelationshipResult.relationshipId,
      );

    await ensureJeaHeaderPackageParts(
      loaded.zip,
      jeaLogoBuffer,
      doi,
    );

    await ensureJeaHeadingStyles(
      loaded.zip,
    );

    await ensureJeaHeadingNumbering(
      loaded.zip,
    );

    await ensureJeaEvenAndOddHeaders(
      loaded.zip,
    );

    await ensureJeaEvenAndOddHeaders(
      loaded.zip,
    );

    loaded.zip.file(
      "word/document.xml",
      documentWithJeaLayout,
    );

    return loaded.zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });
  }
}

function ensureRelationshipNamespace(
  documentXml: string,
): string {
  const documentTagPattern =
    /<w:document\b[^>]*>/;

  const match =
    documentTagPattern.exec(documentXml);

  if (!match) {
    throw new ConflictException(
      "The generated Word document does not contain a w:document root element",
    );
  }

  if (
    /\bxmlns:r=/.test(match[0])
  ) {
    return documentXml;
  }

  const updatedTag =
    match[0].replace(
      />$/,
      ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    );

  return (
    documentXml.slice(0, match.index) +
    updatedTag +
    documentXml.slice(
      match.index + match[0].length,
    )
  );
}

function applyJeaPageLayout(
  documentXml: string,
  headerRelationshipId: string,
  footerRelationshipId: string,
): string {
  const normalizeSection = (
    openingTag: string,
    content: string,
    closingTag: string,
  ): string => {
    let cleaned = content
      .replace(
        /<w:headerReference\b[^>]*\/>/g,
        "",
      )
      .replace(
        /<w:headerReference\b[\s\S]*?<\/w:headerReference>/g,
        "",
      )
      .replace(
        /<w:footerReference\b[^>]*\/>/g,
        "",
      )
      .replace(
        /<w:footerReference\b[\s\S]*?<\/w:footerReference>/g,
        "",
      )
      .replace(
        /<w:pgSz\b[^>]*\/>/g,
        "",
      )
      .replace(
        /<w:pgMar\b[^>]*\/>/g,
        "",
      )
      .replace(
        /<w:titlePg\b[^>]*\/>/g,
        "",
      )
      .replace(
        /<w:titlePg\b[\s\S]*?<\/w:titlePg>/g,
        "",
      );

    const safeHeaderId =
      escapeXml(headerRelationshipId);

    const safeFooterId =
      escapeXml(footerRelationshipId);

    const jeaProperties =
      '<w:headerReference w:type="default" r:id="' +
      safeHeaderId +
      '"/>' +
      '<w:headerReference w:type="first" r:id="' +
      safeHeaderId +
      '"/>' +
      '<w:headerReference w:type="even" r:id="' +
      safeHeaderId +
      '"/>' +

      '<w:footerReference w:type="default" r:id="' +
      safeFooterId +
      '"/>' +
      '<w:footerReference w:type="first" r:id="' +
      safeFooterId +
      '"/>' +
      '<w:footerReference w:type="even" r:id="' +
      safeFooterId +
      '"/>' +

      '<w:titlePg/>' +

      '<w:pgSz w:w="11906" w:h="16838"/>' +

      '<w:pgMar ' +
      'w:top="1417" ' +
      'w:right="1417" ' +
      'w:bottom="1417" ' +
      'w:left="1417" ' +
      'w:header="567" ' +
      'w:footer="567" ' +
      'w:gutter="0"/>';

    return (
      openingTag +
      jeaProperties +
      cleaned +
      closingTag
    );
  };

  let updated =
    documentXml.replace(
      /(<w:sectPr\b[^>]*>)([\s\S]*?)(<\/w:sectPr>)/g,
      (
        _match,
        openingTag: string,
        content: string,
        closingTag: string,
      ) =>
        normalizeSection(
          openingTag,
          content,
          closingTag,
        ),
    );

  updated =
    updated.replace(
      /<w:sectPr\b([^>]*)\/>/g,
      (
        _match,
        attributes: string,
      ) =>
        normalizeSection(
          "<w:sectPr" +
            attributes +
            ">",
          "",
          "</w:sectPr>",
        ),
    );

  return updated;
}

async function ensureJeaHeaderRelationship(
  zip: JSZip,
): Promise<{
  relationshipId: string;
}> {
  const relsPath =
    "word/_rels/document.xml.rels";

  const existingPart =
    zip.file(relsPath);

  let relsXml: string;

  if (existingPart) {
    relsXml =
      await existingPart.async("string");
  } else {
    relsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      "</Relationships>";
  }

  const existingJea =
    /<Relationship\b[^>]*Id="([^"]+)"[^>]*Type="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/header"[^>]*Target="headerJEA\.xml"[^>]*\/>/.exec(
      relsXml,
    );

  if (existingJea) {
    return {
      relationshipId: existingJea[1],
    };
  }

  const usedIds =
    Array.from(
      relsXml.matchAll(
        /\bId="rId(\d+)"/g,
      ),
    ).map(
      (match) => Number(match[1]),
    );

  const nextId =
    usedIds.length > 0
      ? Math.max(...usedIds) + 1
      : 1;

  const relationshipId =
    "rId" + nextId;

  const relationship =
    '<Relationship ' +
    'Id="' +
    relationshipId +
    '" ' +
    'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" ' +
    'Target="headerJEA.xml"/>';

  if (!relsXml.includes("</Relationships>")) {
    throw new ConflictException(
      "The DOCX document relationships part is invalid",
    );
  }

  relsXml =
    relsXml.replace(
      "</Relationships>",
      relationship +
        "</Relationships>",
    );

  zip.file(
    relsPath,
    relsXml,
  );

  return {
    relationshipId,
  };
}

async function ensureJeaFooterRelationship(
  zip: JSZip,
): Promise<{
  relationshipId: string;
}> {
  const relsPath =
    "word/_rels/document.xml.rels";

  const existingPart =
    zip.file(relsPath);

  let relsXml: string;

  if (existingPart) {
    relsXml =
      await existingPart.async("string");
  } else {
    relsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '</Relationships>';
  }

  const existingJea =
    /<Relationship\b[^>]*Id="([^"]+)"[^>]*Type="http:\/\/schemas\.openxmlformats\.org\/officeDocument\/2006\/relationships\/footer"[^>]*Target="footerJEA\.xml"[^>]*\/>/.exec(
      relsXml,
    );

  if (existingJea) {
    return {
      relationshipId: existingJea[1],
    };
  }

  const usedIds =
    Array.from(
      relsXml.matchAll(
        /\bId="rId(\d+)"/g,
      ),
    ).map(
      (match) =>
        Number(match[1]),
    );

  const nextId =
    usedIds.length > 0
      ? Math.max(...usedIds) + 1
      : 1;

  const relationshipId =
    "rId" + nextId;

  const relationship =
    '<Relationship ' +
    'Id="' +
    relationshipId +
    '" ' +
    'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" ' +
    'Target="footerJEA.xml"/>';

  if (
    !relsXml.includes(
      "</Relationships>",
    )
  ) {
    throw new ConflictException(
      "The DOCX relationship part is invalid",
    );
  }

  relsXml =
    relsXml.replace(
      "</Relationships>",
      relationship +
        "</Relationships>",
    );

  zip.file(
    relsPath,
    relsXml,
  );

  return {
    relationshipId,
  };
}

function renderJeaHeaderXml(
  doi?: string | null,
): string {
  const doiLabel = doi?.trim()
    ? `DOI: ${doi.trim()}`
    : "DOI: not assigned";
  const zeroSpacing =
    '<w:spacing ' +
    'w:before="0" ' +
    'w:after="0" ' +
    'w:line="200" ' +
    'w:lineRule="auto"/>';

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +

    '<w:hdr ' +
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +

    '<w:tbl>' +

    '<w:tblPr>' +
    '<w:tblW w:w="9072" w:type="dxa"/>' +
    '<w:tblLayout w:type="fixed"/>' +

    '<w:tblCellMar>' +
    '<w:top w:w="0" w:type="dxa"/>' +
    '<w:left w:w="0" w:type="dxa"/>' +
    '<w:bottom w:w="0" w:type="dxa"/>' +
    '<w:right w:w="0" w:type="dxa"/>' +
    '</w:tblCellMar>' +

    '<w:tblBorders>' +
    '<w:top w:val="nil"/>' +
    '<w:left w:val="nil"/>' +
    '<w:right w:val="nil"/>' +
    '<w:insideH w:val="nil"/>' +
    '<w:insideV w:val="nil"/>' +
    '<w:bottom ' +
    'w:val="single" ' +
    'w:sz="8" ' +
    'w:space="0" ' +
    'w:color="000000"/>' +
    '</w:tblBorders>' +

    '</w:tblPr>' +

    '<w:tblGrid>' +
    '<w:gridCol w:w="5200"/>' +
    '<w:gridCol w:w="3872"/>' +
    '</w:tblGrid>' +

    '<w:tr>' +

    '<w:tc>' +
    '<w:tcPr>' +
    '<w:tcW w:w="5200" w:type="dxa"/>' +
    '<w:vAlign w:val="center"/>' +
    '</w:tcPr>' +

    '<w:p>' +
    '<w:pPr>' +
    zeroSpacing +
    '</w:pPr>' +

    '<w:r>' +
    '<w:drawing>' +

    '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
    '<wp:extent cx="1900000" cy="430000"/>' +
    '<wp:docPr id="9001" name="JEA Logo"/>' +

    '<a:graphic>' +
    '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +

    '<pic:pic>' +

    '<pic:nvPicPr>' +
    '<pic:cNvPr id="9002" name="JEA Logo"/>' +
    '<pic:cNvPicPr/>' +
    '</pic:nvPicPr>' +

    '<pic:blipFill>' +
    '<a:blip r:embed="rId1"/>' +
    '<a:stretch><a:fillRect/></a:stretch>' +
    '</pic:blipFill>' +

    '<pic:spPr>' +
    '<a:xfrm>' +
    '<a:off x="0" y="0"/>' +
    '<a:ext cx="1900000" cy="430000"/>' +
    '</a:xfrm>' +
    '<a:prstGeom prst="rect">' +
    '<a:avLst/>' +
    '</a:prstGeom>' +
    '</pic:spPr>' +

    '</pic:pic>' +

    '</a:graphicData>' +
    '</a:graphic>' +

    '</wp:inline>' +

    '</w:drawing>' +
    '</w:r>' +

    '</w:p>' +
    '</w:tc>' +

    '<w:tc>' +

    '<w:tcPr>' +
    '<w:tcW w:w="3872" w:type="dxa"/>' +
    '<w:vAlign w:val="center"/>' +
    '</w:tcPr>' +

    '<w:p>' +
    '<w:pPr>' +
    '<w:jc w:val="right"/>' +
    zeroSpacing +
    '</w:pPr>' +

    '<w:r>' +
    '<w:rPr>' +
    '<w:sz w:val="18"/>' +
    '<w:szCs w:val="18"/>' +
    '</w:rPr>' +
    '<w:t>ISSN 2217-7973</w:t>' +
    '</w:r>' +
    '</w:p>' +

    '<w:p>' +
    '<w:pPr>' +
    '<w:jc w:val="right"/>' +
    zeroSpacing +
    '</w:pPr>' +

    '<w:r>' +
    '<w:rPr>' +
    '<w:sz w:val="18"/>' +
    '<w:szCs w:val="18"/>' +
    '</w:rPr>' +
    '<w:t>' + escapeXml(doiLabel) + '</w:t>' +
    '</w:r>' +
    '</w:p>' +

    '</w:tc>' +

    '</w:tr>' +
    '</w:tbl>' +

    '</w:hdr>'
  );
}

function renderJeaFooterXml(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +

    '<w:ftr ' +
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +

    '<w:p>' +

    '<w:pPr>' +

    '<w:pBdr>' +
    '<w:top ' +
    'w:val="single" ' +
    'w:sz="8" ' +
    'w:space="4" ' +
    'w:color="000000"/>' +
    '</w:pBdr>' +

    '<w:spacing ' +
    'w:before="0" ' +
    'w:after="0"/>' +

    '<w:jc w:val="center"/>' +

    '</w:pPr>' +

    '<w:r>' +
    '<w:fldChar w:fldCharType="begin"/>' +
    '</w:r>' +

    '<w:r>' +
    '<w:instrText xml:space="preserve"> PAGE </w:instrText>' +
    '</w:r>' +

    '<w:r>' +
    '<w:fldChar w:fldCharType="end"/>' +
    '</w:r>' +

    '</w:p>' +

    '</w:ftr>'
  );
}

function renderJeaHeaderRelationshipsXml(): string {
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship ' +
    'Id="rId1" ' +
    'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" ' +
    'Target="media/jea-header-logo.png"/>' +
    '</Relationships>'
  );
}

async function ensureJeaEvenAndOddHeaders(
  zip: JSZip,
): Promise<void> {
  const settingsPath =
    "word/settings.xml";

  const settingsPart =
    zip.file(settingsPath);

  if (!settingsPart) {
    return;
  }

  let settingsXml =
    await settingsPart.async(
      "string",
    );

  if (
    settingsXml.includes(
      "<w:evenAndOddHeaders",
    )
  ) {
    return;
  }

  if (
    !settingsXml.includes(
      "</w:settings>",
    )
  ) {
    throw new ConflictException(
      "The DOCX settings part is invalid",
    );
  }

  settingsXml =
    settingsXml.replace(
      "</w:settings>",
      "<w:evenAndOddHeaders/>" +
        "</w:settings>",
    );

  zip.file(
    settingsPath,
    settingsXml,
  );
}

async function ensureJeaHeadingStyles(
  zip: JSZip,
): Promise<void> {
  const stylesPath =
    "word/styles.xml";

  const stylesPart =
    zip.file(stylesPath);

  if (!stylesPart) {
    return;
  }

  let stylesXml =
    await stylesPart.async("string");

  const updateHeadingStyle = (
    xml: string,
    styleId: string,
    sizeHalfPoints: number,
  ): string => {
    const stylePattern =
      new RegExp(
        '<w:style\\b[^>]*w:styleId="' +
          styleId +
          '"[^>]*>[\\s\\S]*?</w:style>',
      );

    const matches =
      xml.match(
        new RegExp(
          stylePattern.source,
          "g",
        ),
      ) ?? [];

    if (matches.length !== 1) {
      throw new ConflictException(
        "Expected exactly one Word style " +
          styleId +
          ", found " +
          matches.length,
      );
    }

    const originalStyle =
      matches[0];

    let updatedStyle =
      originalStyle;

    // -----------------------------------------------------
    // Paragraph properties
    // -----------------------------------------------------

    const pPrPattern =
      /<w:pPr>[\s\S]*?<\/w:pPr>/;

    const pPrMatch =
      pPrPattern.exec(updatedStyle);

    let newPPr =
      pPrMatch?.[0] ??
      "<w:pPr></w:pPr>";

    newPPr =
      newPPr
        .replace(
          /<w:keepNext\b[^>]*\/>/g,
          "",
        )
        .replace(
          /<w:jc\b[^>]*\/>/g,
          "",
        )
        .replace(
          /<w:spacing\b[^>]*\/>/g,
          "",
        );

    newPPr =
      newPPr.replace(
        "</w:pPr>",
        "<w:keepNext/>" +
          '<w:jc w:val="left"/>' +
          '<w:spacing ' +
          'w:before="240" ' +
          'w:after="120"/>' +
          "</w:pPr>",
      );

    if (pPrMatch) {
      updatedStyle =
        updatedStyle.replace(
          pPrPattern,
          newPPr,
        );
    } else {
      updatedStyle =
        updatedStyle.replace(
          />/,
          ">" + newPPr,
        );
    }

    // -----------------------------------------------------
    // Run properties
    //
    // IMPORTANT:
    // Remove theme fonts and theme colors completely.
    // JEA headings must not depend on the Word theme.
    // -----------------------------------------------------

    const rPrPattern =
      /<w:rPr>[\s\S]*?<\/w:rPr>/;

    const rPrMatch =
      rPrPattern.exec(updatedStyle);

    let newRPr =
      rPrMatch?.[0] ??
      "<w:rPr></w:rPr>";

    newRPr =
      newRPr
        .replace(
          /<w:rFonts\b[^>]*\/>/g,
          "",
        )
        .replace(
          /<w:color\b[^>]*\/>/g,
          "",
        )
        .replace(
          /<w:b\b[^>]*\/>/g,
          "",
        )
        .replace(
          /<w:bCs\b[^>]*\/>/g,
          "",
        )
        .replace(
          /<w:sz\b[^>]*\/>/g,
          "",
        )
        .replace(
          /<w:szCs\b[^>]*\/>/g,
          "",
        );

    newRPr =
      newRPr.replace(
        "</w:rPr>",
        '<w:rFonts ' +
          'w:ascii="Times New Roman" ' +
          'w:hAnsi="Times New Roman" ' +
          'w:eastAsia="Times New Roman" ' +
          'w:cs="Times New Roman"/>' +
          "<w:b/>" +
          "<w:bCs/>" +
          '<w:color w:val="000000"/>' +
          '<w:sz w:val="' +
          sizeHalfPoints +
          '"/>' +
          '<w:szCs w:val="' +
          sizeHalfPoints +
          '"/>' +
          "</w:rPr>",
      );

    if (rPrMatch) {
      updatedStyle =
        updatedStyle.replace(
          rPrPattern,
          newRPr,
        );
    } else {
      updatedStyle =
        updatedStyle.replace(
          "</w:style>",
          newRPr +
            "</w:style>",
        );
    }

    return xml.replace(
      originalStyle,
      updatedStyle,
    );
  };

  stylesXml =
    updateHeadingStyle(
      stylesXml,
      "Heading1",
      28,
    );

  stylesXml =
    updateHeadingStyle(
      stylesXml,
      "Heading2",
      24,
    );

  zip.file(
    stylesPath,
    stylesXml,
  );
}

async function ensureJeaHeadingNumbering(
  zip: JSZip,
): Promise<void> {
  const stylesPath =
    "word/styles.xml";

  const numberingPath =
    "word/numbering.xml";

  const stylesPart =
    zip.file(stylesPath);

  const numberingPart =
    zip.file(numberingPath);

  if (
    !stylesPart ||
    !numberingPart
  ) {
    return;
  }

  let stylesXml =
    await stylesPart.async("string");

  let numberingXml =
    await numberingPart.async("string");

  // =======================================================
  // HEADING 1 STYLE
  // Explicitly bind to numbering level 0 / numId 1.
  // =======================================================

  const heading1Pattern =
    /<w:style\b[^>]*w:styleId="Heading1"[^>]*>[\s\S]*?<\/w:style>/;

  const heading1Match =
    heading1Pattern.exec(stylesXml);

  if (!heading1Match) {
    throw new ConflictException(
      "Heading1 style was not found in word/styles.xml",
    );
  }

  let heading1 =
    heading1Match[0];

  const heading1PPrPattern =
    /<w:pPr>[\s\S]*?<\/w:pPr>/;

  const heading1PPrMatch =
    heading1PPrPattern.exec(heading1);

  if (!heading1PPrMatch) {
    throw new ConflictException(
      "Heading1 does not contain paragraph properties",
    );
  }

  let heading1PPr =
    heading1PPrMatch[0];

  heading1PPr =
    heading1PPr.replace(
      /<w:numPr>[\s\S]*?<\/w:numPr>/g,
      "",
    );

  heading1PPr =
    heading1PPr.replace(
      "</w:pPr>",
      "<w:numPr>" +
        '<w:ilvl w:val="0"/>' +
        '<w:numId w:val="1"/>' +
        "</w:numPr>" +
        "</w:pPr>",
    );

  heading1 =
    heading1.replace(
      heading1PPrPattern,
      heading1PPr,
    );

  stylesXml =
    stylesXml.replace(
      heading1Match[0],
      heading1,
    );

  // =======================================================
  // HEADING 2 STYLE
  // Explicitly bind to numbering level 1 / numId 1.
  // =======================================================

  const heading2Pattern =
    /<w:style\b[^>]*w:styleId="Heading2"[^>]*>[\s\S]*?<\/w:style>/;

  const heading2Match =
    heading2Pattern.exec(stylesXml);

  if (!heading2Match) {
    throw new ConflictException(
      "Heading2 style was not found in word/styles.xml",
    );
  }

  let heading2 =
    heading2Match[0];

  const heading2PPrPattern =
    /<w:pPr>[\s\S]*?<\/w:pPr>/;

  const heading2PPrMatch =
    heading2PPrPattern.exec(heading2);

  if (!heading2PPrMatch) {
    throw new ConflictException(
      "Heading2 does not contain paragraph properties",
    );
  }

  let heading2PPr =
    heading2PPrMatch[0];

  heading2PPr =
    heading2PPr.replace(
      /<w:numPr>[\s\S]*?<\/w:numPr>/g,
      "",
    );

  heading2PPr =
    heading2PPr.replace(
      "</w:pPr>",
      "<w:numPr>" +
        '<w:ilvl w:val="1"/>' +
        '<w:numId w:val="1"/>' +
        "</w:numPr>" +
        "</w:pPr>",
    );

  heading2 =
    heading2.replace(
      heading2PPrPattern,
      heading2PPr,
    );

  stylesXml =
    stylesXml.replace(
      heading2Match[0],
      heading2,
    );

  // =======================================================
  // RESOLVE numId=1 -> abstractNumId
  // =======================================================

  const numInstancePattern =
    /<w:num\b[^>]*w:numId="1"[^>]*>[\s\S]*?<\/w:num>/;

  const numInstanceMatch =
    numInstancePattern.exec(
      numberingXml,
    );

  if (!numInstanceMatch) {
    throw new ConflictException(
      "JEA heading numbering instance numId=1 was not found",
    );
  }

  const abstractIdMatch =
    /<w:abstractNumId w:val="([^"]+)"\/>/.exec(
      numInstanceMatch[0],
    );

  if (!abstractIdMatch) {
    throw new ConflictException(
      "JEA heading abstract numbering id could not be resolved",
    );
  }

  const abstractNumId =
    abstractIdMatch[1];

  const abstractPattern =
    new RegExp(
      '<w:abstractNum\\b[^>]*w:abstractNumId="' +
        abstractNumId +
        '"[^>]*>[\\s\\S]*?</w:abstractNum>',
    );

  const abstractMatch =
    abstractPattern.exec(
      numberingXml,
    );

  if (!abstractMatch) {
    throw new ConflictException(
      "JEA abstract heading numbering definition was not found",
    );
  }

  let abstractNumbering =
    abstractMatch[0];

  // =======================================================
  // LEVEL 0 = Heading 1
  //
  // 1.
  // 2.
  // ...
  // 13.
  // =======================================================

  const level0Pattern =
    /<w:lvl\b[^>]*w:ilvl="0"[^>]*>[\s\S]*?<\/w:lvl>/;

  const level0Match =
    level0Pattern.exec(
      abstractNumbering,
    );

  if (!level0Match) {
    throw new ConflictException(
      "Heading1 numbering level 0 was not found",
    );
  }

  let level0 =
    level0Match[0];

  level0 =
    level0
      .replace(
        /\s+w:tentative="[^"]*"/g,
        "",
      )
      .replace(
        /<w:numFmt\b[^>]*\/>/g,
        '<w:numFmt w:val="decimal"/>',
      )
      .replace(
        /<w:pStyle\b[^>]*\/>/g,
        "",
      )
      .replace(
        /<w:lvlText\b[^>]*\/>/g,
        '<w:lvlText w:val="%1."/>',
      );

  level0 =
    level0.replace(
      /<w:numFmt w:val="decimal"\/>/,
      '<w:numFmt w:val="decimal"/>' +
        '<w:pStyle w:val="Heading1"/>',
    );

  abstractNumbering =
    abstractNumbering.replace(
      level0Match[0],
      level0,
    );

  // =======================================================
  // LEVEL 1 = Heading 2
  //
  // 1.1
  // 1.2
  // ...
  // 13.1
  // 13.2
  // 13.3
  // =======================================================

  const level1Pattern =
    /<w:lvl\b[^>]*w:ilvl="1"[^>]*>[\s\S]*?<\/w:lvl>/;

  const level1Match =
    level1Pattern.exec(
      abstractNumbering,
    );

  if (!level1Match) {
    throw new ConflictException(
      "Heading2 numbering level 1 was not found",
    );
  }

  let level1 =
    level1Match[0];

  level1 =
    level1
      .replace(
        /\s+w:tentative="[^"]*"/g,
        "",
      )
      .replace(
        /<w:numFmt\b[^>]*\/>/g,
        '<w:numFmt w:val="decimal"/>',
      )
      .replace(
        /<w:pStyle\b[^>]*\/>/g,
        "",
      )
      .replace(
        /<w:lvlText\b[^>]*\/>/g,
        '<w:lvlText w:val="%1.%2"/>',
      );

  level1 =
    level1.replace(
      /<w:numFmt w:val="decimal"\/>/,
      '<w:numFmt w:val="decimal"/>' +
        '<w:pStyle w:val="Heading2"/>',
    );

  abstractNumbering =
    abstractNumbering.replace(
      level1Match[0],
      level1,
    );

  numberingXml =
    numberingXml.replace(
      abstractMatch[0],
      abstractNumbering,
    );

  zip.file(
    stylesPath,
    stylesXml,
  );

  zip.file(
    numberingPath,
    numberingXml,
  );
}

async function ensureJeaHeaderPackageParts(
  zip: JSZip,
  logoBuffer: Buffer,
  doi?: string | null,
): Promise<void> {
  zip.file(
    "word/headerJEA.xml",
    renderJeaHeaderXml(doi),
  );

  zip.file(
    "word/_rels/headerJEA.xml.rels",
    renderJeaHeaderRelationshipsXml(),
  );

  zip.file(
    "word/media/jea-header-logo.png",
    logoBuffer,
  );

  zip.file(
    "word/footerJEA.xml",
    renderJeaFooterXml(),
  );

  const contentTypesPart =
    zip.file("[Content_Types].xml");

  if (!contentTypesPart) {
    throw new ConflictException(
      "The DOCX package does not contain [Content_Types].xml",
    );
  }

  let contentTypesXml =
    await contentTypesPart.async("string");

  if (
    !contentTypesXml.includes(
      'PartName="/word/headerJEA.xml"',
    )
  ) {
    if (
      !contentTypesXml.includes(
        "</Types>",
      )
    ) {
      throw new ConflictException(
        "The DOCX content types part is invalid",
      );
    }

    contentTypesXml =
      contentTypesXml.replace(
        "</Types>",
        '<Override ' +
          'PartName="/word/headerJEA.xml" ' +
          'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' +
          "</Types>",
      );
  }

  if (
    !/Extension="png"/i.test(
      contentTypesXml,
    )
  ) {
    contentTypesXml =
      contentTypesXml.replace(
        "</Types>",
        '<Default ' +
          'Extension="png" ' +
          'ContentType="image/png"/>' +
          "</Types>",
      );
  }


  if (
    !contentTypesXml.includes(
      'PartName="/word/footerJEA.xml"',
    )
  ) {
    if (
      !contentTypesXml.includes(
        "</Types>",
      )
    ) {
      throw new ConflictException(
        "The DOCX content types part is invalid",
      );
    }

    contentTypesXml =
      contentTypesXml.replace(
        "</Types>",
        '<Override ' +
          'PartName="/word/footerJEA.xml" ' +
          'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
          "</Types>",
      );
  }

  zip.file(
    "[Content_Types].xml",
    contentTypesXml,
  );
}

function formatEditorialDate(
  value?: string | null,
): string | null {
  if (!value?.trim()) {
    return null;
  }

  const parsed =
    new Date(value);

  if (
    Number.isNaN(
      parsed.getTime(),
    )
  ) {
    return null;
  }

  return new Intl.DateTimeFormat(
    "en-GB",
    {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    },
  ).format(parsed);
}

function decodeWordXmlText(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function paragraphVisibleText(
  paragraphXml: string,
): string {
  const parts: string[] = [];
  const textPattern =
    /<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g;

  let match: RegExpExecArray | null;

  while (
    (match = textPattern.exec(paragraphXml)) !== null
  ) {
    parts.push(
      decodeWordXmlText(match[1]),
    );
  }

  return parts
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

function isIntroductionHeading(
  value: string,
): boolean {
  return /^(?:\d+(?:\.\d+)*[\.\s]*)?introduction[\s.:]*$/i.test(
    value.trim(),
  );
}

function findIntroductionParagraphIndex(
  bodyXml: string,
): number {
  const paragraphPattern =
    /<w:p\b[\s\S]*?<\/w:p>/g;

  let match: RegExpExecArray | null;

  while (
    (match = paragraphPattern.exec(bodyXml)) !== null
  ) {
    const visibleText =
      paragraphVisibleText(match[0]);

    if (isIntroductionHeading(visibleText)) {
      return match.index;
    }
  }

  return -1;
}

function isReferencesHeading(
  value: string,
): boolean {
  return /^(?:\d+(?:\.\d+)*[\.\s]*)?(?:references|list of references)[\s.:]*$/i.test(
    value.trim(),
  );
}

function hasReferencesHeading(
  bodyXml: string,
): boolean {
  const paragraphPattern =
    /<w:p\b[\s\S]*?<\/w:p>/g;

  let match: RegExpExecArray | null;

  while (
    (match = paragraphPattern.exec(bodyXml)) !== null
  ) {
    if (
      isReferencesHeading(
        paragraphVisibleText(match[0]),
      )
    ) {
      return true;
    }
  }

  return false;
}

function wordHeadingParagraph(
  text: string,
  level: 1 | 2,
): string {
  const style =
    level === 1
      ? "Heading1"
      : "Heading2";

  const sizeHalfPoints =
    level === 1 ? 28 : 24;

  return (
    "<w:p>" +
    "<w:pPr>" +
    '<w:pStyle w:val="' +
    style +
    '"/>' +
    '<w:keepNext/>' +
    '<w:jc w:val="left"/>' +
    '<w:spacing w:before="240" w:after="120"/>' +
    "</w:pPr>" +
    "<w:r>" +
    "<w:rPr>" +
    "<w:b/>" +
    '<w:sz w:val="' +
    sizeHalfPoints +
    '"/>' +
    '<w:szCs w:val="' +
    sizeHalfPoints +
    '"/>' +
    "</w:rPr>" +
    '<w:t xml:space="preserve">' +
    escapeXml(text) +
    "</w:t>" +
    "</w:r>" +
    "</w:p>"
  );
}

function insertBeforeReferencesHeading(
  bodyXml: string,
  declarationsXml: string,
): string {
  if (!declarationsXml) {
    return bodyXml;
  }

  const paragraphPattern =
    /<w:p\b[\s\S]*?<\/w:p>/g;

  const references: Array<{
    index: number;
    text: string;
  }> = [];

  let match: RegExpExecArray | null;

  while (
    (match =
      paragraphPattern.exec(bodyXml)) !==
    null
  ) {
    const visibleText =
      paragraphVisibleText(
        match[0],
      );

    if (
      isReferencesHeading(
        visibleText,
      )
    ) {
      references.push({
        index: match.index,
        text: visibleText,
      });
    }
  }

  if (references.length === 0) {
    throw new ConflictException(
      "The accepted production source does not contain a recognizable References heading",
    );
  }

  if (references.length > 1) {
    throw new ConflictException(
      "The accepted production source contains multiple recognizable References headings",
    );
  }

  const referencesIndex =
    references[0].index;

  return (
    bodyXml.slice(
      0,
      referencesIndex,
    ) +
    declarationsXml +
    bodyXml.slice(
      referencesIndex,
    )
  );
}

function insertBeforeFinalSectionProperties(
  bodyXml: string,
  contentXml: string,
): string {
  if (!contentXml) {
    return bodyXml;
  }

  const selfClosingSectPrPattern =
    /<w:sectPr\b[^>]*\/>\s*$/;

  const pairedSectPrPattern =
    /<w:sectPr\b[\s\S]*?<\/w:sectPr>\s*$/;

  const selfClosingMatch =
    selfClosingSectPrPattern.exec(bodyXml);

  if (selfClosingMatch?.index !== undefined) {
    return (
      bodyXml.slice(0, selfClosingMatch.index) +
      contentXml +
      bodyXml.slice(selfClosingMatch.index)
    );
  }

  const pairedMatch =
    pairedSectPrPattern.exec(bodyXml);

  if (pairedMatch?.index !== undefined) {
    return (
      bodyXml.slice(0, pairedMatch.index) +
      contentXml +
      bodyXml.slice(pairedMatch.index)
    );
  }

  throw new ConflictException(
    "The accepted production source does not contain final Word section properties",
  );
}

type WordParagraphOptions = {
  bold?: boolean;
  sizeHalfPoints?: number;
  align?: "left" | "center" | "right";
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wordFrontMatterAuthorsWithAffiliations(
  authors: Array<{
    fullName: string;
    affiliationNumber: number;
    isCorresponding: boolean;
  }>,
): string {
  const runs: string[] = [];

  authors.forEach(
    (author, index) => {
      if (index > 0) {
        runs.push(
          '<w:r>' +
            '<w:t xml:space="preserve">; </w:t>' +
          '</w:r>',
        );
      }

      runs.push(
        '<w:r>' +
          '<w:rPr>' +
            '<w:b/>' +
            '<w:i/>' +
            '<w:iCs/>' +
            '<w:sz w:val="22"/>' +
            '<w:szCs w:val="22"/>' +
          '</w:rPr>' +
          '<w:t xml:space="preserve">' +
            escapeXml(author.fullName) +
          '</w:t>' +
        '</w:r>',
      );

      runs.push(
        '<w:r>' +
          '<w:rPr>' +
            '<w:b/>' +
            '<w:i/>' +
            '<w:iCs/>' +
            '<w:sz w:val="22"/>' +
            '<w:szCs w:val="22"/>' +
            '<w:vertAlign w:val="superscript"/>' +
          '</w:rPr>' +
          '<w:t>' +
            String(author.affiliationNumber) +
            (
              author.isCorresponding
                ? "*"
                : ""
            ) +
          '</w:t>' +
        '</w:r>',
      );
    },
  );

  return (
    '<w:p>' +
      '<w:pPr>' +
        '<w:jc w:val="center"/>' +
        '<w:spacing w:before="0" w:after="0"/>' +
      '</w:pPr>' +
      runs.join("") +
    '</w:p>'
  );
}

function wordFrontMatterAffiliationParagraph(
  affiliationNumber: number,
  value: string,
): string {
  return (
    '<w:p>' +
      '<w:pPr>' +
        '<w:spacing w:before="0" w:after="0"/>' +
      '</w:pPr>' +

      '<w:r>' +
        '<w:rPr>' +
          '<w:i/>' +
          '<w:iCs/>' +
          '<w:sz w:val="22"/>' +
          '<w:szCs w:val="22"/>' +
          '<w:vertAlign w:val="superscript"/>' +
        '</w:rPr>' +
        '<w:t>' +
          String(affiliationNumber) +
        '</w:t>' +
      '</w:r>' +

      '<w:r>' +
        '<w:rPr>' +
          '<w:i/>' +
          '<w:iCs/>' +
          '<w:sz w:val="22"/>' +
          '<w:szCs w:val="22"/>' +
        '</w:rPr>' +
        '<w:t xml:space="preserve"> ' +
          escapeXml(value) +
        '</w:t>' +
      '</w:r>' +

    '</w:p>'
  );
}

function wordFrontMatterAuthorParagraph(
  value: string,
): string {
  return (
    "<w:p>" +
    "<w:pPr>" +
    '<w:jc w:val="center"/>' +
    '<w:spacing w:before="0" w:after="0"/>' +
    "</w:pPr>" +
    "<w:r>" +
    "<w:rPr>" +
    "<w:b/>" +
    "<w:i/>" +
    "<w:iCs/>" +
    "</w:rPr>" +
    '<w:t xml:space="preserve">' +
    escapeXml(value) +
    "</w:t>" +
    "</w:r>" +
    "</w:p>"
  );
}

function wordFrontMatterCorrespondingParagraph(
  label: string,
  value: string,
): string {
  return (
    "<w:p>" +
    '<w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>' +
    "<w:r>" +
    "<w:rPr>" +
    "<w:b/>" +
    "<w:i/>" +
    "<w:iCs/>" +
    '<w:sz w:val="22"/>' +
    '<w:szCs w:val="22"/>' +
    "</w:rPr>" +
    '<w:t xml:space="preserve">' +
    escapeXml(label + ": ") +
    "</w:t>" +
    "</w:r>" +
    "<w:r>" +
    "<w:rPr>" +
    "<w:i/>" +
    "<w:iCs/>" +
    '<w:sz w:val="22"/>' +
    '<w:szCs w:val="22"/>' +
    "</w:rPr>" +
    '<w:t xml:space="preserve">' +
    escapeXml(value) +
    "</w:t>" +
    "</w:r>" +
    "</w:p>"
  );
}

function wordFrontMatterLabelParagraph(
  label: string,
  value: string,
): string {
  return (
    "<w:p>" +
    '<w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>' +
    "<w:r>" +
    "<w:rPr>" +
    "<w:b/>" +
    '<w:sz w:val="22"/>' +
    '<w:szCs w:val="22"/>' +
    "</w:rPr>" +
    '<w:t xml:space="preserve">' +
    escapeXml(label + ": ") +
    "</w:t>" +
    "</w:r>" +
    "<w:r>" +
    "<w:rPr>" +
    '<w:sz w:val="22"/>' +
    '<w:szCs w:val="22"/>' +
    "</w:rPr>" +
    '<w:t xml:space="preserve">' +
    escapeXml(value) +
    "</w:t>" +
    "</w:r>" +
    "</w:p>"
  );
}

function wordFrontMatterPageBreak(): string {
  return (
    "<w:p>" +
    "<w:r>" +
    '<w:br w:type="page"/>' +
    "</w:r>" +
    "</w:p>"
  );
}

function wordRun(
  value: string,
  options: {
    bold?: boolean;
    sizeHalfPoints?: number;
  } = {},
): string {
  const properties: string[] = [];

  if (options.bold) {
    properties.push("<w:b/>");
  }

  if (options.sizeHalfPoints) {
    properties.push(
      '<w:sz w:val="' +
        options.sizeHalfPoints +
        '"/>',
    );
    properties.push(
      '<w:szCs w:val="' +
        options.sizeHalfPoints +
        '"/>',
    );
  }

  const runProperties =
    properties.length > 0
      ? "<w:rPr>" + properties.join("") + "</w:rPr>"
      : "";

  return (
    "<w:r>" +
    runProperties +
    '<w:t xml:space="preserve">' +
    escapeXml(value) +
    "</w:t></w:r>"
  );
}

function wordParagraph(
  value: string,
  options: WordParagraphOptions = {},
): string {
  let paragraphProperties = "";

  if (options.align) {
    paragraphProperties =
      '<w:pPr><w:jc w:val="' +
      options.align +
      '"/></w:pPr>';
  }

  return (
    "<w:p>" +
    paragraphProperties +
    wordRun(value, {
      bold: options.bold,
      sizeHalfPoints: options.sizeHalfPoints,
    }) +
    "</w:p>"
  );
}

function wordLabelParagraph(
  label: string,
  value: string,
): string {
  return (
    "<w:p>" +
    wordRun(label + ": ", { bold: true }) +
    wordRun(value) +
    "</w:p>"
  );
}
