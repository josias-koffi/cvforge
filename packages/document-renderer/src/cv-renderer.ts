import type { CVDocumentContent } from "@cvforge/types";
import { educationDateText, experienceDateTexts, singleDateText } from "@cvforge/types";
import {
  escapeAttribute,
  escapeHtml,
  renderContactLine,
  SHARED_PDF_STYLES,
} from "./shared";
import { documentLabels, drivingLicenseText } from "./labels";

function renderList(items: string[]) {
  if (items.length === 0) {
    return "";
  }

  // The bullet is written into the text, not left to `list-style`. A CSS list
  // marker is drawn into the PDF but never lands in its text layer, so an ATS
  // reading the extracted text saw a wall of undifferentiated lines and our own
  // CV came back "experiences not detailed in bullet points".
  return `<ul>${items
    .map((item) => `<li>${BULLET}&nbsp;${escapeHtml(item)}</li>`)
    .join("")}</ul>`;
}

const BULLET = "•";

export function renderCvPdfHtml(cvContent: CVDocumentContent) {
  const candidate = cvContent.candidate;
  const labels = documentLabels(cvContent.language);
  const locale = cvContent.language ?? "fr";

  const skillsSection = (() => {
    const categories = cvContent.skills.categories;
    if (categories && categories.length > 0) {
      return `
        <section class="section skills-section">
          <h2>${labels.keySkills}</h2>
          ${categories
            .map(
              (cat) =>
                `<p><strong>${escapeHtml(cat.label)}</strong> : ${cat.items.map((i) => escapeHtml(i)).join(" · ")}</p>`,
            )
            .join("")}
        </section>
      `;
    }
    if (cvContent.skills.hard.length > 0) {
      return `
        <section class="section skills-section">
          <h2>${labels.skills}</h2>
          <p class="skills-inline">${cvContent.skills.hard
            .slice(0, 12)
            .map((s) => escapeHtml(s))
            .join(" · ")}</p>
        </section>
      `;
    }
    return "";
  })();

  const sections = [
    cvContent.candidate.summary
      ? `
        <section class="section">
          <h2>${labels.profile}</h2>
          <p>${escapeHtml(cvContent.candidate.summary)}</p>
        </section>
      `
      : "",
    skillsSection,
    cvContent.experiences.length > 0
      ? `
        <section class="section">
          <h2>${labels.experiences}</h2>
          ${cvContent.experiences
            .map((experience) => {
              const dates = experienceDateTexts(experience, locale);

              return `
                <article class="item">
                  <div class="item__header">
                    <div>
                      <h3>${escapeHtml(experience.position)}</h3>
                      <p class="company">${escapeHtml(experience.company)}</p>
                    </div>
                    <p class="date-range">${escapeHtml(
                      `${dates.startDate} – ${dates.endDate}`,
                    )}</p>
                  </div>
                  ${experience.description ? `<p>${escapeHtml(experience.description)}</p>` : ""}
                  ${renderList(experience.achievements)}
                </article>
              `;
            })
            .join("")}
        </section>
      `
      : "",
    cvContent.education.length > 0
      ? `
        <section class="section">
          <h2>${labels.education}</h2>
          ${cvContent.education
            .map(
              (education) => `
                <article class="item">
                  <div class="item__header">
                    <div>
                      <h3>${escapeHtml(education.degree)}</h3>
                      <p class="company">${escapeHtml(
                        [education.institution, education.mention]
                          .filter(Boolean)
                          .join(" · "),
                      )}</p>
                    </div>
                    <p class="date-range">${escapeHtml(educationDateText(education, locale))}</p>
                  </div>
                  ${education.description ? `<p>${escapeHtml(education.description)}</p>` : ""}
                </article>
              `,
            )
            .join("")}
        </section>
      `
      : "",
    cvContent.interests
      ? `
        <section class="section">
          <h2>${labels.interests}</h2>
          <p>${escapeHtml(cvContent.interests)}</p>
        </section>
      `
      : "",
    cvContent.languages.length > 0
      ? `
        <section class="section">
          <h2>${labels.languages}</h2>
          <p>${cvContent.languages
            .map((language) =>
              escapeHtml(`${language.language} ${language.level}`),
            )
            .join(" · ")}</p>
        </section>
      `
      : "",
    cvContent.certifications.length > 0
      ? `
        <section class="section">
          <h2>${labels.certifications}</h2>
          <p>${cvContent.certifications
            .map((c) => escapeHtml(`${c.title} (${singleDateText(c, locale)}) · ${c.issuer}`))
            .join(" · ")}</p>
        </section>
      `
      : "",
    cvContent.projects.length > 0
      ? `
        <section class="section">
          <h2>${labels.projects}</h2>
          ${cvContent.projects
            .map(
              (project) => `
                <article class="item">
                  <h3>${escapeHtml(project.title)}</h3>
                  <p>${escapeHtml(project.description)}</p>
                  ${
                    project.url
                      ? `<p class="muted">${escapeAttribute(project.url)}</p>`
                      : ""
                  }
                </article>
              `,
            )
            .join("")}
        </section>
      `
      : "",
  ]
    .filter((section) => section.length > 0)
    .join("");

  return `<!doctype html>
<html lang="${cvContent.language ?? "fr"}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>CVforge CV export</title>
    <style>
      ${SHARED_PDF_STYLES}

      main {
        display: grid;
        gap: 0.5rem;
      }

      .sheet {
        display: grid;
        gap: 0.5rem;
      }

      h2 {
        font-size: 10pt;
        font-variant: small-caps;
        font-weight: bold;
        color: #1a1a1a;
        border-bottom: 1px solid #d0cdc8;
        padding-bottom: 0.15rem;
        margin-top: 5pt;
        margin-bottom: 0.2rem;
      }

      h3 {
        font-size: 10pt;
        font-weight: bold;
        line-height: 1.1;
      }

      h4 {
        font-size: 9.5pt;
        font-weight: bold;
        margin-bottom: 0.1rem;
      }

      .company {
        font-size: 9.5pt;
        font-style: italic;
        color: #1a1a1a;
      }

      .date-range {
        font-size: 9pt;
        color: #6b6860;
        white-space: nowrap;
      }

      .section {
        display: grid;
        gap: 0.25rem;
        break-inside: avoid;
        page-break-inside: avoid;
      }

      .item {
        display: grid;
        gap: 0.1rem;
        margin-bottom: 4pt;
        break-inside: avoid;
        page-break-inside: avoid;
      }

      .item__header {
        display: flex;
        justify-content: space-between;
        gap: 0.5rem;
        align-items: baseline;
      }

      ul {
        margin: 0;
        padding-left: 0;
        list-style: none;
      }

      li {
        font-size: 9.5pt;
        line-height: 1.1;
        padding-left: 1.1rem;
        text-indent: -1.1rem;
      }

      li + li {
        margin-top: 0.05rem;
      }

      .skills-inline {
        font-size: 9.5pt;
        line-height: 1.4;
      }

      .skills-section {
        border-top: 1px solid #d0cdc8;
        padding-top: 0.2rem;
      }

      .skills-section p {
        font-size: 9.5pt;
        line-height: 1.35;
      }
    </style>
  </head>
  <body>
    <main>
      <section class="sheet">
        <header class="hero">
          <h1>${escapeHtml(`${candidate.firstName} ${candidate.lastName}`.trim())}</h1>
          <p class="title">${escapeHtml(candidate.title)}</p>
          <p class="contact">
            ${renderContactLine(
              [
                candidate.phone,
                candidate.email,
                candidate.city,
                drivingLicenseText(candidate.drivingLicenses, cvContent.language),
              ],
              candidate.links,
            )}
          </p>
        </header>
        ${sections}
      </section>
    </main>
  </body>
</html>`;
}
