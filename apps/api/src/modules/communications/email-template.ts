import type { EmailCategory } from "./email-classification";

export type JournalEmailAction = {
  label: string;
  url: string;
};

export type JournalEmailInput = {
  category: EmailCategory;
  recipientName?: string;
  title: string;
  preheader?: string;
  intro?: string;
  paragraphs?: string[];
  action?: JournalEmailAction;
  fallbackLink?: boolean;
  noticeTitle?: string;
  notice?: string;
  signOff?: "EDITORIAL" | "SYSTEM" | "PRODUCTION";
};

export type RenderedJournalEmail = {
  html: string;
  text: string;
};

export function renderJournalEmail(
  input: JournalEmailInput,
): RenderedJournalEmail {
  const categoryLabel = categoryName(input.category);

  const greeting = input.recipientName
    ? `Dear ${input.recipientName},`
    : "Dear colleague,";

  const paragraphs = input.paragraphs ?? [];

  const htmlParagraphs = paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;color:#44403c;font-size:15px;line-height:1.7;">${escapeHtml(
          paragraph,
        )}</p>`,
    )
    .join("");

  const button = input.action
    ? `
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0;">
        <tr>
          <td style="border-radius:6px;background:#52634f;">
            <a
              href="${escapeAttribute(input.action.url)}"
              style="display:inline-block;padding:13px 22px;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;"
            >
              ${escapeHtml(input.action.label)}
            </a>
          </td>
        </tr>
      </table>
    `
    : "";

  const fallback =
    input.action && input.fallbackLink !== false
      ? `
        <p style="margin:24px 0 6px;color:#78716c;font-size:12px;line-height:1.6;">
          If the button above does not work, copy and paste this link into your browser:
        </p>
        <p style="margin:0 0 24px;word-break:break-all;color:#52634f;font-size:12px;line-height:1.6;">
          <a href="${escapeAttribute(input.action.url)}" style="color:#52634f;">
            ${escapeHtml(input.action.url)}
          </a>
        </p>
      `
      : "";

  const notice = input.notice
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;">
        <tr>
          <td style="border-left:3px solid #a8a29e;background:#fafaf9;padding:14px 16px;">
            ${
              input.noticeTitle
                ? `<p style="margin:0 0 5px;font-size:13px;font-weight:700;color:#292524;">${escapeHtml(
                    input.noticeTitle,
                  )}</p>`
                : ""
            }
            <p style="margin:0;color:#57534e;font-size:13px;line-height:1.6;">
              ${escapeHtml(input.notice)}
            </p>
          </td>
        </tr>
      </table>
    `
    : "";

  const signOff = signOffHtml(input.signOff ?? "EDITORIAL");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(input.title)}</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    ${escapeHtml(input.preheader ?? input.title)}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f5f4;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;background:#ffffff;border:1px solid #e7e5e4;">
          <tr>
            <td style="padding:26px 32px;border-bottom:1px solid #e7e5e4;">
              <p style="margin:0;color:#52634f;font-size:24px;font-weight:800;letter-spacing:.04em;">JEA</p>
              <p style="margin:4px 0 0;color:#292524;font-size:14px;font-weight:600;">
                Journal of Economy and its Applications
              </p>
              <p style="margin:3px 0 0;color:#78716c;font-size:12px;">
                Published by Ilirias Research Institute
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding:30px 32px 10px;">
              <p style="margin:0 0 10px;color:#52634f;font-size:11px;font-weight:800;letter-spacing:.14em;">
                ${escapeHtml(categoryLabel)}
              </p>

              <h1 style="margin:0 0 24px;color:#1c1917;font-size:25px;line-height:1.25;">
                ${escapeHtml(input.title)}
              </h1>

              <p style="margin:0 0 18px;color:#44403c;font-size:15px;line-height:1.7;">
                ${escapeHtml(greeting)}
              </p>

              ${
                input.intro
                  ? `<p style="margin:0 0 16px;color:#44403c;font-size:15px;line-height:1.7;">${escapeHtml(
                      input.intro,
                    )}</p>`
                  : ""
              }

              ${htmlParagraphs}
              ${button}
              ${fallback}
              ${notice}
              ${signOff}
            </td>
          </tr>

          <tr>
            <td style="padding:20px 32px;background:#fafaf9;border-top:1px solid #e7e5e4;">
              <p style="margin:0;color:#78716c;font-size:11px;line-height:1.6;">
                Journal of Economy and its Applications (JEA)<br />
                Ilirias Research Institute
              </p>
              <p style="margin:8px 0 0;color:#a8a29e;font-size:10px;line-height:1.5;">
                This is an official communication generated through the JEA Journal Management System.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textParts = [
    "JEA - Journal of Economy and its Applications",
    "Ilirias Research Institute",
    "",
    categoryLabel,
    input.title,
    "",
    greeting,
    "",
    input.intro ?? "",
    ...paragraphs,
  ];

  if (input.action) {
    textParts.push(
      "",
      input.action.label,
      input.action.url,
    );
  }

  if (input.notice) {
    textParts.push(
      "",
      input.noticeTitle ?? "Important information",
      input.notice,
    );
  }

  textParts.push(
    "",
    signOffText(input.signOff ?? "EDITORIAL"),
  );

  return {
    html,
    text: textParts.filter(Boolean).join("\n"),
  };
}

function categoryName(category: EmailCategory) {
  const labels: Record<EmailCategory, string> = {
    ACCOUNT: "ACCOUNT & SECURITY",
    AUTHOR: "AUTHOR COMMUNICATION",
    REVIEWER: "PEER REVIEW",
    EDITORIAL: "EDITORIAL COMMUNICATION",
    PRODUCTION: "PRODUCTION & PUBLICATION",
    SYSTEM: "SYSTEM NOTIFICATION",
  };

  return labels[category];
}

function signOffHtml(
  type: "EDITORIAL" | "SYSTEM" | "PRODUCTION",
) {
  const office =
    type === "PRODUCTION"
      ? "Production Office"
      : type === "SYSTEM"
        ? "Journal Management System"
        : "Editorial Office";

  return `
    <div style="margin-top:30px;color:#44403c;font-size:14px;line-height:1.7;">
      <p style="margin:0;">Kind regards,</p>
      <p style="margin:8px 0 0;font-weight:700;">${office}</p>
      <p style="margin:0;">Journal of Economy and its Applications (JEA)</p>
      <p style="margin:0;">Ilirias Research Institute</p>
    </div>
  `;
}

function signOffText(
  type: "EDITORIAL" | "SYSTEM" | "PRODUCTION",
) {
  const office =
    type === "PRODUCTION"
      ? "Production Office"
      : type === "SYSTEM"
        ? "Journal Management System"
        : "Editorial Office";

  return [
    "Kind regards,",
    office,
    "Journal of Economy and its Applications (JEA)",
    "Ilirias Research Institute",
  ].join("\n");
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const replacements: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return replacements[character];
  });
}

function escapeAttribute(value: string) {
  return escapeHtml(value);
}
