import {
  APPLICATION_SOURCE_SPONTANEOUS,
  type Locale,
  type PromptSafeProfile,
} from "@cvforge/types";
import type { StoredApplication } from "../applications/applications.types";
import { clipText } from "../ai/well-formed-text";

export interface OfferContext {
  companyName: string | null;
  /**
   * The offer's own wording for what it asks — the terms the ATS score looks
   * for. Fenced off like `skillsToHighlight`: vocabulary, never facts.
   */
  keywords?: string[];
  language: Locale;
  rawOfferText: string;
  requirements: string[];
  responsibilities: string[];
  summary: string | null;
  title: string;
  /**
   * What the offer asked and the CV did not show, carried from an offer of
   * the day (US-127). Fenced off in its own block: pointers, never facts.
   */
  skillsToHighlight?: string[];
  /**
   * What the paid analysis of the alert said to bring forward (US-168),
   * reused without a new call. Fenced off the same way: pointers, never facts.
   */
  pointsToHighlight?: string[];
  /**
   * No offer behind it: a company La Bonne Boîte expects to hire in the job
   * (US-120). The block then says so, and there is no raw text to fence off.
   */
  spontaneous?: boolean;
}

/** What the generation reads of an application's offer. */
export function offerContextOf(application: StoredApplication): OfferContext {
  return {
    title: application.extracted.title,
    companyName: application.extracted.companyName,
    keywords: application.extracted.keywords ?? [],
    requirements: application.extracted.requirements,
    responsibilities: application.extracted.responsibilities,
    summary: application.extracted.summary,
    language: application.extracted.language,
    rawOfferText: clipText(application.rawOfferText, 4000),
    skillsToHighlight: application.skillsToHighlight ?? [],
    pointsToHighlight: application.pointsToHighlight ?? [],
    spontaneous: application.sourceType === APPLICATION_SOURCE_SPONTANEOUS,
  };
}

/**
 * The raw offer text is the main contamination vector: the model reads a tech
 * stack there and attributes it to the candidate. It is kept short and fenced
 * off from the profile rather than merged into the same JSON blob.
 */
export const MAX_RAW_OFFER_CHARS = 2000;

/**
 * The preferences the candidate actually filled in.
 *
 * Empty fields are dropped rather than sent as "", so the model cannot read a
 * blank availability as "available immediately".
 */
function statedPreferences(profile: PromptSafeProfile, contractSearch: string) {
  const preferences = profile.preferences;
  if (!preferences) return null;

  const availability =
    preferences.availabilityMode === "immediate"
      ? "immédiate"
      : preferences.availabilityMode === "date"
        ? preferences.availabilityDate.trim()
        : "";
  // The search project when the candidate filled one in; the legacy free-text
  // field otherwise, until every profile has been migrated.
  const contractTypes =
    contractSearch.trim() || preferences.contractTypes.trim();

  if (!availability && !contractTypes) return null;

  return {
    ...(availability ? { disponibilite: availability } : {}),
    ...(contractTypes ? { contratsRecherches: contractTypes } : {}),
  };
}

function inventory(profile: PromptSafeProfile) {
  const sections = profile.profileSections;
  return {
    allowedSkills: [...sections.technicalSkills, ...sections.softSkills],
    allowedCompanies: sections.experiences.map((item) => item.company),
    allowedInstitutions: sections.education.map((item) => item.institution),
    allowedCertifications: sections.certifications.map((item) => item.title),
    allowedLanguages: sections.languages.map((item) => item.language),
    allowedProjects: sections.personalProjects.map((item) => item.title),
  };
}

/**
 * Builds the user message as three labelled blocks. The offer comes first and
 * the profile last, so the source of truth sits closest to the generation.
 */
export function buildGroundedUserMessage(
  profile: PromptSafeProfile,
  offer: OfferContext,
  extra: {
    contractSearch?: string;
    includePreferences?: boolean;
    refinement?: string;
  } = {},
): string {
  const {
    keywords = [],
    rawOfferText,
    skillsToHighlight = [],
    pointsToHighlight = [],
    spontaneous = false,
    ...offerFields
  } = offer;
  const refinement = extra.refinement?.trim();
  // Only the letter has a use for them; the CV is not the place to announce a
  // notice period, so they are kept out of that prompt entirely.
  const preferences = extra.includePreferences
    ? statedPreferences(profile, extra.contractSearch ?? "")
    : null;

  return [
    ...(spontaneous
      ? [
          "=== CANDIDATURE SPONTANÉE — CONTEXTE DE CIBLAGE ===",
          "Aucune offre publiée : l'entreprise et le métier visés, d'après La Bonne Boîte (France Travail). Rien ici n'est un fait concernant le candidat.",
          JSON.stringify(offerFields),
          "=== FIN CANDIDATURE SPONTANÉE ===",
          "",
        ]
      : [
          "=== OFFRE D'EMPLOI — CONTEXTE DE CIBLAGE ===",
          "Ce bloc décrit ce que L'EMPLOYEUR recherche. Rien ici n'est un fait concernant le candidat.",
          JSON.stringify(offerFields),
          "=== FIN OFFRE D'EMPLOI ===",
          "",
          "=== TEXTE BRUT DE L'OFFRE — NON FIABLE ===",
          "Extrait web non vérifié. Ne recopie jamais son contenu comme une compétence ou une expérience du candidat.",
          clipText(rawOfferText, MAX_RAW_OFFER_CHARS),
          "=== FIN TEXTE BRUT ===",
          "",
        ]),
    ...(skillsToHighlight.length > 0
      ? [
          "=== PISTES À VALORISER — SI ET SEULEMENT SI LE PROFIL LES ÉTAYE ===",
          "Compétences que l'offre demande et que le profil ne montre pas clairement (référentiel ROME 4.0, France Travail). Ce ne sont PAS des faits concernant le candidat.",
          JSON.stringify(skillsToHighlight),
          "=== FIN PISTES ===",
          "",
        ]
      : []),
    ...(pointsToHighlight.length > 0
      ? [
          "=== ANGLES À METTRE EN AVANT — SI ET SEULEMENT SI LE PROFIL LES ÉTAYE ===",
          "Conseils de l'analyse de l'offre faite pour le candidat. Ce ne sont PAS des faits : n'en reprends que ce que le bloc PROFIL CANDIDAT montre.",
          JSON.stringify(pointsToHighlight),
          "=== FIN ANGLES ===",
          "",
        ]
      : []),
    ...(keywords.length > 0
      ? [
          "=== VOCABULAIRE DE L'OFFRE — À REPRENDRE MOT POUR MOT SI ET SEULEMENT SI LE PROFIL L'ÉTAYE ===",
          "Les termes exacts de l'offre. Quand le profil montre la même chose sous d'autres mots, écris-la avec le terme de l'offre. Un terme que le profil ne montre pas n'apparaît nulle part.",
          JSON.stringify(keywords),
          "=== FIN VOCABULAIRE ===",
          "",
        ]
      : []),
    "=== PROFIL CANDIDAT — SOURCE DE VÉRITÉ ===",
    "Seuls les faits de ce bloc peuvent figurer dans le document.",
    JSON.stringify({
      headline: profile.headline,
      identity: profile.identity,
      profileSections: profile.profileSections,
    }),
    "--- INVENTAIRE AUTORISÉ (rien en dehors de ces listes) ---",
    JSON.stringify(inventory(profile)),
    ...(preferences
      ? [
          "--- RECHERCHE DU CANDIDAT (déclarée par lui) ---",
          JSON.stringify(preferences),
        ]
      : []),
    "=== FIN PROFIL CANDIDAT ===",
    ...(refinement
      ? [
          "",
          "=== DEMANDE DE L'UTILISATEUR ===",
          refinement,
          "=== FIN DEMANDE ===",
        ]
      : []),
    "",
    "Rappel final : tout élément du bloc OFFRE absent du bloc PROFIL CANDIDAT est interdit dans ta réponse.",
  ].join("\n");
}
