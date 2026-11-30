import type {
  CertificationItemProps,
  ContactLink,
  CVDocumentContent,
  CvContentUpdateRequest,
  CvGenerationRequest,
  EducationItemProps,
  ExperienceItemProps,
  LanguageItemProps,
  LetterContentUpdateRequest,
  LetterDocumentContent,
  LetterGenerationRequest,
  ProjectItemProps,
  SkillCategory,
} from "@cvforge/types";
import type { Locale } from "@cvforge/types";
import {
  educationDateFields,
  formatPartialDate,
  formatPeriod,
  isLocale,
  isPartialDate,
  legacyToPartialDate,
  normalizeDrivingLicenses,
  resolvePeriodText,
} from "@cvforge/types";
import { UnprocessableEntityException } from "@nestjs/common";

const MAX_SKILL_CATEGORIES = 5;
const MAX_SKILLS_PER_CATEGORY = 6;
const FORBIDDEN_SKILL_LABEL_PREFIXES = [
  "autre",
  "autres",
  "divers",
  "diverses",
];

export type RawCvJson = {
  candidate?: Record<string, unknown>;
  certifications?: unknown[];
  education?: unknown[];
  experiences?: unknown[];
  interests?: unknown;
  languages?: unknown[];
  projects?: unknown[];
  skills?: { categories?: unknown; hard?: unknown; soft?: unknown };
};

export type RawLetterJson = {
  body?: Record<string, unknown>;
  candidate?: Record<string, unknown>;
  company?: Record<string, unknown>;
  date?: unknown;
  object?: unknown;
  signature?: Record<string, unknown>;
};

function toStr(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

/**
 * Like `toStr`, but an empty string also falls back.
 *
 * The prompt hands the model a JSON skeleton where these fields are `""`, and
 * it often echoes that back — which used to slip past `toStr` and ship a letter
 * with no date and no company city.
 */
function toStrOr(value: unknown, fallback: string): string {
  return toStr(value) || fallback;
}

function toStrArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => toStr(item)).filter((item) => item.length > 0);
}

function uniqueStrings(values: string[], seen = new Set<string>()): string[] {
  return values.filter((value) => {
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function normalizeContactLinks(value: unknown): ContactLink[] {
  if (!Array.isArray(value)) return [];
  return normalizeItems(value, (item) => {
    const label = toStr(item.label);
    const url = toStr(item.url);
    return label && url ? { label, url } : null;
  });
}

function languageField(value: unknown) {
  return isLocale(value) ? { language: value } : {};
}

function isForbiddenSkillLabel(label: string): boolean {
  const normalized = label.toLocaleLowerCase("fr");
  return FORBIDDEN_SKILL_LABEL_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix} `),
  );
}

function normalizeItems<T>(
  raw: unknown[],
  mapper: (value: Record<string, unknown>) => T | null,
): T[] {
  return raw
    .map((item) =>
      item && typeof item === "object"
        ? mapper(item as Record<string, unknown>)
        : null,
    )
    .filter((item): item is T => item !== null);
}

interface NormalizeOptions {
  locale: Locale;
  /** Generation orders by recency; a manual save keeps the user's own order. */
  sort: boolean;
}

function structuredDate(value: unknown): string | undefined {
  const text = toStr(value);

  return isPartialDate(text) ? text : undefined;
}

/**
 * Structured dates are optional and only kept when the user set them. The legacy
 * free text then follows them, in the document language, so every reader that
 * still looks at startDate / endDate / year keeps working. Without structured
 * dates the stored text is returned untouched.
 */
function experienceDates(
  item: Record<string, unknown>,
  locale: Locale,
): Pick<
  ExperienceItemProps,
  "current" | "end" | "endDate" | "start" | "startDate"
> {
  const start = structuredDate(item.start);
  const end = structuredDate(item.end);
  const current = item.current === true;

  if (!start && !end && !current) {
    return legacyExperienceDates(
      toStr(item.startDate),
      toStr(item.endDate),
      locale,
    );
  }

  const text = resolvePeriodText({ current, end, start }, "", "", locale);

  return {
    ...(current ? { current } : {}),
    ...(end && !current ? { end } : {}),
    endDate: text.end,
    ...(start ? { start } : {}),
    startDate: text.start,
  };
}

const PRESENT_PATTERN =
  /^(présent|present|aujourd'hui|en cours|actuel|current|now)$/i;

/**
 * Free-text dates (an experience saved before structured dates, rewritten by
 * the model as "Sep. 2024") put in the same format as the structured ones, so
 * one CV no longer mixes "janvier 2020" and "Oct. 2021". A text that does not
 * read as a month and a year is kept as written.
 */
function legacyExperienceDates(
  startDate: string,
  endDate: string,
  locale: Locale,
): { endDate: string; startDate: string } {
  const start = legacyToPartialDate(startDate);
  const current = PRESENT_PATTERN.test(endDate.trim());
  const end = current ? undefined : legacyToPartialDate(endDate);

  return {
    endDate: current
      ? formatPeriod({ current: true }, locale)
      : end
        ? formatPartialDate(end, locale)
        : endDate,
    startDate: start ? formatPartialDate(start, locale) : startDate,
  };
}

function singleDate(
  item: Record<string, unknown>,
  locale: Locale,
): { date?: string; year: string } {
  const date = structuredDate(item.date);

  return date
    ? { date, year: formatPartialDate(date, locale) }
    : { year: toStr(item.year) };
}

function normalizeExperiences(
  raw: unknown[],
  { locale, sort }: NormalizeOptions,
): ExperienceItemProps[] {
  const experiences = normalizeItems(raw, (item) => {
    const description = toStr(item.description);

    return {
      achievements: withoutRepetitions(
        toStrArray(item.achievements),
        description,
      ),
      company: toStr(item.company),
      description,
      ...experienceDates(item, locale),
      position: toStr(item.position),
    };
  });

  return sort ? sortMostRecentFirst(experiences) : experiences;
}

/**
 * Drops an achievement that only restates the role's context sentence, or a
 * previous achievement.
 *
 * Both are built from the same `results` field of the profile, so the collision
 * is structural rather than accidental: a real generated CV carried
 * "Développement d'un portail patient utilisé par 40 000 personnes" as its
 * description *and* as a bullet, and another repeated a line verbatim. The
 * prompt now forbids it; this makes it impossible, which is the difference
 * between an instruction and a guarantee.
 *
 * Wording is compared, not characters — a reformulation is what the model
 * produces, and an exact-match check would never fire.
 */
function withoutRepetitions(achievements: string[], description: string) {
  const kept: string[][] = [];
  const context = meaningfulTokens(description);

  return achievements.filter((achievement) => {
    const tokens = meaningfulTokens(achievement);

    if (restates(tokens, context)) return false;
    if (kept.some((previous) => restates(tokens, previous))) return false;

    kept.push(tokens);

    return true;
  });
}

/** Share of one line's words the other already contains. */
const RESTATEMENT_OVERLAP = 0.85;
/** Below this, two lines are too short for overlap to mean anything. */
const MIN_COMPARABLE_TOKENS = 4;

function restates(tokens: string[], other: string[]) {
  if (tokens.length < MIN_COMPARABLE_TOKENS || other.length === 0) return false;

  const haystack = new Set(other);
  const shared = tokens.filter((token) => haystack.has(token)).length;

  return shared / tokens.length >= RESTATEMENT_OVERLAP;
}

function meaningfulTokens(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 2);
}

/**
 * Most recent experience first, whatever order the profile was captured in.
 *
 * Reverse chronology is the convention every ATS and every recruiter reads a
 * career by, and our own score docks a CV that lacks it — so producing it is
 * not a liberty, it is consistency. A real generated CV listed a 2021-2024 role
 * above a role still running, and lost the points for it.
 *
 * Sorted server-side rather than asked of the model: ordering is arithmetic, and
 * the model reorders nothing it was told to copy. Ties and undated entries keep
 * their original position, so an unparsable date never shuffles a career.
 */
function sortMostRecentFirst(
  experiences: ExperienceItemProps[],
): ExperienceItemProps[] {
  return experiences
    .map((experience, index) => ({ experience, index }))
    .sort((a, b) => {
      const delta = endsAt(b.experience) - endsAt(a.experience);

      return delta !== 0 ? delta : a.index - b.index;
    })
    .map(({ experience }) => experience);
}

/** An ongoing role outranks every dated one; an undated one sorts last. */
function endsAt(experience: ExperienceItemProps) {
  const value = `${experience.endDate}`.trim();

  if (ONGOING.test(value)) return Number.MAX_SAFE_INTEGER;

  const year = /(19|20)\d{2}/.exec(value);

  return year ? Number(year[0]) : Number.MIN_SAFE_INTEGER;
}

const ONGOING = /^(present|présent|aujourd|current|now|en cours)/i;

function normalizeEducation(
  raw: unknown[],
  locale: Locale,
): EducationItemProps[] {
  return normalizeItems(raw, (item) => ({
    description: toStr(item.description),
    degree: toStr(item.degree),
    institution: toStr(item.institution),
    mention: toStr(item.mention),
    ...educationDateFields(item, locale),
  }));
}

function normalizeCertifications(
  raw: unknown[],
  locale: Locale,
): CertificationItemProps[] {
  return normalizeItems(raw, (item) => ({
    issuer: toStr(item.issuer),
    title: toStr(item.title),
    ...singleDate(item, locale),
  }));
}

function normalizeLanguages(raw: unknown[]): LanguageItemProps[] {
  return normalizeItems(raw, (item) => ({
    language: toStr(item.language),
    level: toStr(item.level),
  }));
}

function normalizeProjects(raw: unknown[]): ProjectItemProps[] {
  return normalizeItems(raw, (item) => ({
    description: toStr(item.description),
    title: toStr(item.title),
    url: toStr(item.url),
  }));
}

export function normalizeSkillCategories(
  raw: unknown,
): SkillCategory[] | undefined {
  if (!Array.isArray(raw)) return undefined;

  const seenItems = new Set<string>();
  const categories = normalizeItems(raw, (item) => {
    const label = toStr(item.label) || toStr(item.category);
    if (!label || isForbiddenSkillLabel(label)) {
      return null;
    }

    const items = uniqueStrings(toStrArray(item.items), seenItems).slice(
      0,
      MAX_SKILLS_PER_CATEGORY,
    );
    return items.length > 0 ? { label, items } : null;
  }).slice(0, MAX_SKILL_CATEGORIES);

  return categories.length > 0 ? categories : undefined;
}

function buildSkills(raw: RawCvJson["skills"]): CVDocumentContent["skills"] {
  const categories = normalizeSkillCategories(raw?.categories);
  const hard = categories
    ? categories.flatMap((category) => category.items)
    : uniqueStrings(toStrArray(raw?.hard));
  return { hard, soft: [], ...(categories ? { categories } : {}) };
}

export function extractJsonFromContent<T>(raw: string): T {
  const fencedMatch = raw.match(/```json\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1] ?? raw;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new UnprocessableEntityException(
      "La génération IA n'a pas retourné un JSON exploitable.",
    );
  }

  try {
    return JSON.parse(candidate.slice(start, end + 1)) as T;
  } catch {
    throw new UnprocessableEntityException(
      "La génération IA a retourné un JSON invalide.",
    );
  }
}

export function normalizeCvJson(
  raw: RawCvJson,
  localFields: CvGenerationRequest["localFields"],
  promptProfile: CvGenerationRequest["promptProfile"],
): CVDocumentContent {
  const candidate = raw.candidate ?? {};
  return {
    candidate: {
      city: toStr(candidate.city),
      // Like the links: copied from the profile, the model never sees it.
      drivingLicenses: normalizeDrivingLicenses(localFields.drivingLicenses),
      email: localFields.email,
      firstName: toStr(candidate.firstName),
      lastName: localFields.lastName,
      // Links are identifiers: re-injected locally like the name and contacts,
      // never taken from the model, which would otherwise guess a profile URL.
      links: localFields.links ?? [],
      phone: localFields.phone,
      summary: toStr(candidate.summary),
      title: toStr(candidate.title),
    },
    certifications: normalizeCertifications(raw.certifications ?? [], "fr"),
    education: normalizeEducation(raw.education ?? [], "fr"),
    experiences: normalizeExperiences(raw.experiences ?? [], {
      locale: "fr",
      sort: true,
    }),
    interests:
      toStr(promptProfile.profileSections.interests) || toStr(raw.interests),
    languages: normalizeLanguages(raw.languages ?? []),
    projects: normalizeProjects(raw.projects ?? []),
    skills: buildSkills(raw.skills),
  };
}

export function normalizeUpdatedCvContent(
  value: CvContentUpdateRequest["cvContent"],
): CVDocumentContent {
  const categories = normalizeSkillCategories(value.skills?.categories);
  const locale: Locale = isLocale(value.language) ? value.language : "fr";
  return {
    candidate: {
      city: toStr(value.candidate.city),
      drivingLicenses: normalizeDrivingLicenses(
        value.candidate.drivingLicenses,
      ),
      email: toStr(value.candidate.email),
      firstName: toStr(value.candidate.firstName),
      lastName: toStr(value.candidate.lastName),
      links: normalizeContactLinks(value.candidate.links),
      phone: toStr(value.candidate.phone),
      summary: toStr(value.candidate.summary),
      title: toStr(value.candidate.title),
    },
    certifications: normalizeCertifications(value.certifications ?? [], locale),
    education: normalizeEducation(value.education ?? [], locale),
    experiences: normalizeExperiences(value.experiences ?? [], {
      locale,
      sort: false,
    }),
    interests: toStr(value.interests),
    ...languageField(value.language),
    languages: normalizeLanguages(value.languages ?? []),
    projects: normalizeProjects(value.projects ?? []),
    skills: {
      hard: uniqueStrings(toStrArray(value.skills?.hard)),
      soft: uniqueStrings(toStrArray(value.skills?.soft)),
      ...(categories ? { categories } : {}),
    },
  };
}

export function normalizeLetterJson(
  raw: RawLetterJson,
  localFields: LetterGenerationRequest["localFields"],
  fallbackCompanyName: string | null,
  fallbackCompanyCity: string | null,
  fallbackObject: string,
): LetterDocumentContent {
  const candidate = raw.candidate ?? {};
  const signature = raw.signature ?? {};
  const paragraph4 = toStr(raw.body?.paragraph4);
  return {
    body: {
      paragraph1: toStr(raw.body?.paragraph1),
      paragraph2: toStr(raw.body?.paragraph2),
      paragraph3: toStr(raw.body?.paragraph3),
      ...(paragraph4 ? { paragraph4 } : {}),
    },
    candidate: {
      city: toStr(candidate.city),
      email: localFields.email,
      firstName: toStr(candidate.firstName),
      lastName: localFields.lastName,
      links: localFields.links ?? [],
      phone: localFields.phone,
      title: toStr(candidate.title),
    },
    company: {
      city: toStrOr(raw.company?.city, fallbackCompanyCity ?? ""),
      name: toStrOr(raw.company?.name, fallbackCompanyName ?? ""),
    },
    date: toStrOr(raw.date, new Date().toISOString().slice(0, 10)),
    object: toStrOr(raw.object, fallbackObject),
    signature: {
      firstName: toStrOr(signature.firstName, toStr(candidate.firstName)),
      lastName: localFields.lastName,
    },
  };
}

export function normalizeUpdatedLetterContent(
  value: LetterContentUpdateRequest["letterContent"],
): LetterDocumentContent {
  const paragraph4 = toStr(value.body.paragraph4);
  return {
    body: {
      paragraph1: toStr(value.body.paragraph1),
      paragraph2: toStr(value.body.paragraph2),
      paragraph3: toStr(value.body.paragraph3),
      ...(paragraph4 ? { paragraph4 } : {}),
    },
    candidate: {
      city: toStr(value.candidate.city),
      email: toStr(value.candidate.email),
      firstName: toStr(value.candidate.firstName),
      lastName: toStr(value.candidate.lastName),
      links: normalizeContactLinks(value.candidate.links),
      phone: toStr(value.candidate.phone),
      title: toStr(value.candidate.title),
    },
    company: {
      city: toStr(value.company.city),
      name: toStr(value.company.name),
    },
    date: toStr(value.date),
    ...languageField(value.language),
    object: toStr(value.object),
    signature: {
      firstName: toStr(value.signature.firstName),
      lastName: toStr(value.signature.lastName),
    },
  };
}
