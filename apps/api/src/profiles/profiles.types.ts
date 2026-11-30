export type ProfileExperienceEntry = {
  company: string;
  current?: boolean;
  end?: string;
  period: string;
  results: string;
  role: string;
  start?: string;
};

export type ProfileEducationEntry = {
  current?: boolean;
  date?: string;
  description: string;
  degree: string;
  end?: string;
  honors: string;
  institution: string;
  start?: string;
  year: string;
};

export type ProfileCertificationEntry = {
  date?: string;
  issuer: string;
  title: string;
  year: string;
};

export type ProfilePreferences = {
  availabilityDate: string;
  availabilityMode: "immediate" | "date" | "";
  contractTypes: string;
};

export type ProfileLanguageEntry = {
  language: string;
  level: string;
};

export type ProfileProjectEntry = {
  description: string;
  link: string;
  title: string;
};

export type ProfileContactLink = {
  label: string;
  url: string;
};

export type StoredProfile = {
  headline: string;
  id: string;
  identity: {
    city: string;
    drivingLicenses: string[];
    email: string;
    firstName: string;
    lastName: string;
    links: ProfileContactLink[];
    phone: string;
  };
  label: string;
  meta: {
    lastSavedAt: string | null;
    maxProfiles: number | null;
    source: "empty" | "onboarding" | "storage";
  };
  preferences: ProfilePreferences;
  sections: {
    certifications: ProfileCertificationEntry[];
    education: ProfileEducationEntry[];
    experiences: ProfileExperienceEntry[];
    interests: string;
    languages: ProfileLanguageEntry[];
    personalProjects: ProfileProjectEntry[];
    softSkills: string[];
    summary: string;
    technicalSkills: string[];
  };
};

export type StoredProfileRegistry = {
  activeProfileId: string;
  profiles: StoredProfile[];
  userEmail: string;
  version: 2;
};

/** DI token for the profiles store. */
export const PROFILES_STORE = Symbol("PROFILES_STORE");

export type ProfilesStore = {
  save(
    userEmail: string,
    registry: StoredProfileRegistry,
  ): Promise<StoredProfileRegistry>;
  findByUserEmail(userEmail: string): Promise<StoredProfileRegistry | null>;
  deleteByUserEmail(userEmail: string): Promise<number>;
};


