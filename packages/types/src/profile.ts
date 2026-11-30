import type { ContactLink } from "./documents";

export interface CvLocalFields {
  /** Re-injected from the profile like the links; the model never writes it. */
  drivingLicenses?: string[];
  email: string;
  lastName: string;
  /** Re-injected locally like the other identifiers, never generated. */
  links?: ContactLink[];
  phone: string;
}

export interface PromptSafeIdentity {
  candidateToken: string;
  city: string;
  firstName: string;
}

export interface PromptSafeProfileSections {
  certifications: Array<{
    date?: string;
    issuer: string;
    title: string;
    year: string;
  }>;
  education: Array<{
    current?: boolean;
    date?: string;
    description?: string;
    degree: string;
    end?: string;
    honors: string;
    institution: string;
    start?: string;
    year: string;
  }>;
  experiences: Array<{
    company: string;
    current?: boolean;
    end?: string;
    period: string;
    results: string;
    role: string;
    start?: string;
  }>;
  interests: string;
  languages: Array<{ language: string; level: string }>;
  personalProjects: Array<{
    description: string;
    link: string;
    title: string;
  }>;
  softSkills: string[];
  summary: string;
  technicalSkills: string[];
}

export type AvailabilityMode = "immediate" | "date" | "";

/**
 * What the candidate is looking for, as opposed to what they have done.
 *
 * Only reaches the cover letter: a CV states facts, a letter is where telling a
 * recruiter when you can start and on what contract belongs. Salary is
 * deliberately absent — French practice keeps it out of the letter.
 */
export interface ProfilePreferences {
  availabilityDate: string;
  availabilityMode: AvailabilityMode;
  contractTypes: string;
}

export interface PromptSafeProfile {
  headline: string;
  identity: PromptSafeIdentity;
  /** Absent on CV generation, which has no use for them. */
  preferences?: ProfilePreferences;
  profileSections: PromptSafeProfileSections;
}

export interface CvGenerationRequest {
  localFields: CvLocalFields;
  promptProfile: PromptSafeProfile;
  /**
   * Which profile the document is generated from. The server reads the search
   * project attached to it — the contracts the candidate is looking for — and
   * checks the profile belongs to the caller.
   */
  profileId?: string;
}

/** What a generation request is built from: the web editor's profile or the stored one. */
export interface GenerationSourceProfile {
  headline: string;
  identity: {
    city: string;
    drivingLicenses: string[];
    email: string;
    firstName: string;
    lastName: string;
    links: ContactLink[];
    phone: string;
  };
  preferences: ProfilePreferences;
  sections: PromptSafeProfileSections;
}

/**
 * Personal identifiers stay local; only pseudonymised data reaches the prompt.
 * Shared by the web app and the MCP tools (ADR-032) so both send the same.
 */
export function buildGenerationRequest(
  profile: GenerationSourceProfile,
): CvGenerationRequest {
  return {
    localFields: {
      drivingLicenses: profile.identity.drivingLicenses,
      email: profile.identity.email.trim(),
      lastName: profile.identity.lastName.trim(),
      links: profile.identity.links
        .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
        .filter((link) => link.label && link.url),
      phone: profile.identity.phone.trim(),
    },
    promptProfile: {
      headline: profile.headline.trim(),
      identity: {
        candidateToken: "[CANDIDATE]",
        city: profile.identity.city.trim(),
        firstName: profile.identity.firstName.trim(),
      },
      preferences: profile.preferences,
      profileSections: profile.sections,
    },
  };
}

export interface LetterGenerationRequest extends CvGenerationRequest {
  refinement?: string;
}

export interface ImportedCvProfilePatch {
  headline: string;
  identity: {
    city: string;
    drivingLicenses: string[];
    firstName: string;
    links: ContactLink[];
  };
  sections: PromptSafeProfileSections;
}

export interface ImportedCvExtractionResult {
  extractedProfile: ImportedCvProfilePatch;
  omittedFields: string[];
  qualityLimits: string[];
  source: {
    filename: string;
    mimeType: string;
    textLength: number;
  };
}
