import { describe, expect, it } from "vitest";
import type { CVDocumentContent, LetterDocumentContent } from "@cvforge/types";
import { renderCvPdfHtml, renderLetterPdfHtml } from "./index";

const cvContent: CVDocumentContent = {
  candidate: {
    city: "Paris",
    email: "alice@example.com",
    firstName: "Alice",
    lastName: "Martin",
    links: [{ label: "LinkedIn", url: "linkedin.com/in/alice" }],
    phone: "+33600000000",
    summary: "Profil cible",
    title: "Engineer",
  },
  certifications: [{ issuer: "AWS", title: "Architect", year: "2025" }],
  education: [
    {
      degree: "Master",
      description: "Systèmes distribués",
      institution: "Université",
      mention: "Bien",
      year: "2020",
    },
  ],
  experiences: [
    {
      achievements: ["Résultat mesurable"],
      company: "CVforge",
      description: "Description",
      endDate: "2026",
      position: "Engineer",
      startDate: "2024",
    },
  ],
  interests: "Lecture",
  languages: [{ language: "Anglais", level: "C1" }],
  projects: [
    {
      description: "Outil interne",
      title: "Plateforme",
      url: "https://example.com?a=1&b=2",
    },
  ],
  skills: {
    categories: [{ items: ["TypeScript", "NestJS"], label: "Backend" }],
    hard: ["TypeScript"],
    soft: ["Communication"],
  },
};

const letterContent: LetterDocumentContent = {
  body: {
    paragraph1: "Premier paragraphe.",
    paragraph2: "Deuxième paragraphe.",
    paragraph3: "Troisième paragraphe.",
  },
  candidate: {
    city: "Paris",
    email: "alice@example.com",
    firstName: "Alice",
    lastName: "Martin",
    links: [{ label: "LinkedIn", url: "linkedin.com/in/alice" }],
    phone: "+33600000000",
    title: "Engineer",
  },
  company: { city: "Lyon", name: "Acme" },
  date: "10 juin 2026",
  object: "Candidature",
  signature: { firstName: "Alice", lastName: "Martin" },
};

describe("document renderer", () => {
  it("renders the CV preview and PDF from the same ordered model", () => {
    const html = renderCvPdfHtml(cvContent);

    expect(html).toContain(
      "var(--preview-margin-inline, 7.143%)",
    );
    expect(html).toContain("<strong>Backend</strong> : TypeScript · NestJS");
    expect(html.indexOf("Profil")).toBeLessThan(html.indexOf("Compétences clés"));
    expect(html.indexOf("Compétences clés")).toBeLessThan(
      html.indexOf("Expériences"),
    );
    expect(html).toContain("Formation");
    expect(html).toContain("Centres d'intérêt");
    expect(html).toContain("Anglais C1");
    expect(html).toContain("Architect (2025) · AWS");
    expect(html).toContain("https://example.com?a=1&amp;b=2");
  });

  it("renders contact links as clickable labels, not raw URLs", () => {
    const html = renderCvPdfHtml(cvContent);

    expect(html).toContain('<a href="https://linkedin.com/in/alice">LinkedIn</a>');
    expect(html).not.toMatch(/class="contact">[^<]*linkedin\.com/);
  });

  it("lists the driving licences on the contact line, in the document's language", () => {
    const candidate = { ...cvContent.candidate, drivingLicenses: ["A", "B"] };

    expect(renderCvPdfHtml({ ...cvContent, candidate })).toContain("Permis A, B");
    expect(renderCvPdfHtml({ ...cvContent, candidate, language: "en" })).toContain(
      "Driving licence A, B",
    );
    expect(renderCvPdfHtml(cvContent)).not.toContain("Permis");
  });

  it("falls back to flat skills and omits empty optional sections", () => {
    const html = renderCvPdfHtml({
      ...cvContent,
      candidate: { ...cvContent.candidate, summary: "" },
      certifications: [],
      education: [],
      experiences: [],
      interests: "",
      languages: [],
      projects: [],
      skills: {
        categories: [],
        hard: ["TypeScript", "<Node>"],
        soft: [],
      },
    });

    expect(html).toContain("<h2>Compétences</h2>");
    expect(html).toContain("TypeScript · &lt;Node&gt;");
    expect(html).not.toContain("<h2>Profil</h2>");
    expect(html).not.toContain("<h2>Expériences</h2>");
  });

  it("omits the skills section when no rendered skill is available", () => {
    const html = renderCvPdfHtml({
      ...cvContent,
      skills: { categories: [], hard: [], soft: ["Communication"] },
    });

    expect(html).not.toContain("<h2>Compétences</h2>");
    expect(html).not.toContain("<h2>Compétences clés</h2>");
  });

  it("renders the letter with its print-equivalent screen margins", () => {
    const html = renderLetterPdfHtml(letterContent);

    expect(html).toContain("--preview-margin-inline: 11.905%");
    expect(html).toContain("<strong>Objet :</strong> Candidature");
    expect(html).toContain("Paris, le 10 juin 2026");
  });

  it("renders optional letter content and escapes user text", () => {
    const html = renderLetterPdfHtml({
      ...letterContent,
      body: {
        ...letterContent.body,
        paragraph4: "Merci & à bientôt.",
      },
      candidate: {
        ...letterContent.candidate,
        title: "",
      },
      object: "<Lead> & plateforme",
    });

    expect(html).toContain("Merci &amp; à bientôt.");
    expect(html).toContain("&lt;Lead&gt; &amp; plateforme");
    expect(html).not.toContain('class="contact-program"');
  });

  it("renders English section headings for English documents", () => {
    const html = renderCvPdfHtml({ ...cvContent, language: "en" });

    expect(html).toContain('<html lang="en">');
    expect(html).toContain("<h2>Profile</h2>");
    expect(html).toContain("<h2>Key skills</h2>");
    expect(html).toContain("<h2>Experience</h2>");
    expect(html).toContain("<h2>Education</h2>");
    expect(html).not.toContain("Formation");

    const letter = renderLetterPdfHtml({ ...letterContent, language: "en" });
    expect(letter).toContain("<strong>Subject:</strong>");
  });
});

/**
 * Two typographic choices that an ATS reads, and that cost us 41 points on our
 * own scanner before they were found.
 *
 * A PDF is judged on its text layer, not on its appearance. A CSS list marker
 * is drawn but never written there, and `letter-spacing` on a heading pushes
 * the glyphs far enough apart that the extractor reads the gaps as spaces —
 * "EX P É R I E N C E S", which matches no section name anywhere.
 */
describe("what survives into the PDF text layer", () => {
  it("writes the bullet into the text rather than leaving it to list-style", () => {
    const html = renderCvPdfHtml(cvContent);

    expect(html).toContain("•&nbsp;");
    expect(html).toContain("list-style: none");
  });

  it("never letter-spaces a section heading", () => {
    expect(renderCvPdfHtml(cvContent)).not.toMatch(/letter-spacing:\s*0\.0[1-9]/);
  });
});

describe("structured dates", () => {
  const structured: CVDocumentContent = {
    ...cvContent,
    certifications: [{ date: "2025-06", issuer: "AWS", title: "Architect", year: "2025" }],
    experiences: [
      {
        ...cvContent.experiences[0],
        current: true,
        start: "2024-03",
        startDate: "texte obsolète",
      },
    ],
  };

  it("formats them in the document language", () => {
    const fr = renderCvPdfHtml(structured);
    expect(fr).toContain("mars 2024 – Présent");
    expect(fr).toContain("Architect (juin 2025)");

    const en = renderCvPdfHtml({ ...structured, language: "en" });
    expect(en).toContain("Mar 2024 – Present");
    expect(en).toContain("Architect (Jun 2025)");
  });

  it("shows legacy free text as is when no structured date exists", () => {
    const html = renderCvPdfHtml({
      ...cvContent,
      experiences: [{ ...cvContent.experiences[0], endDate: "Hiver 2021", startDate: "Été 2019" }],
    });
    expect(html).toContain("Été 2019 – Hiver 2021");
  });
  it("shows a training's period, an ongoing one as in progress", () => {
    const content: CVDocumentContent = {
      ...cvContent,
      education: [
        { ...cvContent.education[0], current: true, start: "2024-09", year: "2024" },
      ],
    };
    expect(renderCvPdfHtml(content)).toContain("septembre 2024 – En cours");
    expect(renderCvPdfHtml({ ...content, language: "en" })).toContain(
      "Sep 2024 – In progress",
    );
  });
});
