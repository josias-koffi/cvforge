import {
  documentLabels,
  drivingLicenseText,
  sanitizeHref,
} from "@cvforge/document-renderer";
import type { CandidateIdentity, CVDocumentContent, LetterDocumentContent } from "@cvforge/types";
import { educationDateText, experienceDateTexts, singleDateText } from "@cvforge/types";
import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";

function paragraph(text: string, options: { bold?: boolean } = {}) {
  return new Paragraph({
    children: [new TextRun({ bold: options.bold, text })],
    spacing: { after: 140 },
  });
}

/** Contact line children: scalar values as plain text, links as clickable labels. */
function contactLineChildren(
  scalarValues: string[],
  links: CandidateIdentity["links"],
) {
  const linkRuns = links
    .map((link) => ({ label: link.label.trim(), url: sanitizeHref(link.url) }))
    .filter((link): link is { label: string; url: string } => Boolean(link.label && link.url))
    .map(
      (link) =>
        new ExternalHyperlink({
          // Not Word's blue "Hyperlink" style: the colour of the rest of the line.
          children: [new TextRun({ text: link.label, underline: {} })],
          link: link.url,
        }),
    );

  const scalarRuns = scalarValues.filter(Boolean).map((value) => new TextRun(value));
  const separator = () => new TextRun(" | ");

  return [...scalarRuns, ...linkRuns].flatMap((run, index) =>
    index === 0 ? [run] : [separator(), run],
  );
}

function sectionHeading(text: string) {
  return new Paragraph({
    children: [new TextRun({ bold: true, text })],
    heading: HeadingLevel.HEADING_2,
    spacing: { after: 120, before: 180 },
  });
}

function bullet(text: string) {
  return new Paragraph({
    bullet: { level: 0 },
    children: [new TextRun(text)],
    spacing: { after: 80 },
  });
}

export function renderCvDocx(content: CVDocumentContent) {
  const candidate = content.candidate;
  const labels = documentLabels(content.language);
  const locale = content.language ?? "fr";
  const children: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          bold: true,
          size: 34,
          text: `${candidate.firstName} ${candidate.lastName}`.trim(),
        }),
      ],
      spacing: { after: 120 },
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun(candidate.title)],
      spacing: { after: 120 },
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: contactLineChildren(
        [
          candidate.phone,
          candidate.email,
          candidate.city,
          drivingLicenseText(candidate.drivingLicenses, content.language),
        ],
        candidate.links,
      ),
      spacing: { after: 240 },
    }),
  ];

  if (candidate.summary) {
    children.push(sectionHeading(labels.profile), paragraph(candidate.summary));
  }

  if (content.experiences.length > 0) {
    children.push(sectionHeading(labels.experiences));
    content.experiences.forEach((experience) => {
      const dates = experienceDateTexts(experience, locale);
      children.push(
        paragraph(
          `${experience.position} - ${experience.company} (${dates.startDate} - ${dates.endDate})`,
          { bold: true },
        ),
        paragraph(experience.description),
        ...experience.achievements.map(bullet),
      );
    });
  }

  if (content.education.length > 0) {
    children.push(sectionHeading(labels.education));
    content.education.forEach((education) => {
      children.push(
        paragraph(
          `${education.degree} - ${education.institution} (${educationDateText(education, locale)})`,
          { bold: true },
        ),
      );
      if (education.mention) {
        children.push(paragraph(education.mention));
      }
      if (education.description) {
        children.push(paragraph(education.description));
      }
    });
  }

  if (content.skills.hard.length > 0 || content.skills.soft.length > 0) {
    children.push(sectionHeading(labels.skills));
    if (content.skills.hard.length > 0) {
      children.push(
        paragraph(`Hard skills: ${content.skills.hard.join(", ")}`),
      );
    }
    if (content.skills.soft.length > 0) {
      children.push(
        paragraph(`Soft skills: ${content.skills.soft.join(", ")}`),
      );
    }
  }

  if (content.interests) {
    children.push(
      sectionHeading(labels.interests),
      paragraph(content.interests),
    );
  }

  if (content.languages.length > 0) {
    children.push(sectionHeading(labels.languages));
    content.languages.forEach((language) => {
      children.push(paragraph(`${language.language} - ${language.level}`));
    });
  }

  if (content.certifications.length > 0) {
    children.push(sectionHeading(labels.certifications));
    content.certifications.forEach((certification) => {
      children.push(
        paragraph(
          `${certification.title} - ${certification.issuer} (${singleDateText(certification, locale)})`,
        ),
      );
    });
  }

  if (content.projects.length > 0) {
    children.push(sectionHeading(labels.projects));
    content.projects.forEach((project) => {
      children.push(paragraph(project.title, { bold: true }));
      children.push(paragraph(project.description));
      if (project.url) {
        children.push(paragraph(project.url));
      }
    });
  }

  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}

export function renderLetterDocx(content: LetterDocumentContent) {
  const candidate = content.candidate;
  const placeDate = [candidate.city, content.date]
    .filter(Boolean)
    .join(", le ");
  const bodyParagraphs = [
    paragraph(content.body.paragraph1),
    paragraph(content.body.paragraph2),
    paragraph(content.body.paragraph3),
    ...(content.body.paragraph4 ? [paragraph(content.body.paragraph4)] : []),
  ];
  const children = [
    new Paragraph({
      children: [
        new TextRun({
          bold: true,
          size: 28,
          text: `${candidate.firstName} ${candidate.lastName}`.trim(),
        }),
      ],
      spacing: { after: 80 },
    }),
    ...(candidate.title ? [paragraph(candidate.title)] : []),
    new Paragraph({
      children: contactLineChildren(
        [candidate.phone, candidate.email, candidate.city],
        candidate.links,
      ),
      spacing: { after: 140 },
    }),
    paragraph(content.company.name),
    paragraph(content.company.city),
    paragraph(content.date),
    paragraph(`${documentLabels(content.language).letterObject} ${content.object}`, { bold: true }),
    ...bodyParagraphs,
    ...(placeDate ? [paragraph(placeDate)] : []),
    paragraph(
      `${content.signature.firstName} ${content.signature.lastName}`.trim(),
      { bold: true },
    ),
  ];

  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}
