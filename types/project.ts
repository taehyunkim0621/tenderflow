// A real list (it exists when the app runs, so we can check values against it)...
export const AUSTRALIAN_STATES = [
  "NSW",
  "VIC",
  "QLD",
  "WA",
  "SA",
  "TAS",
  "ACT",
  "NT",
] as const;

// ...and the union type is built from that list, so they can never disagree.
export type AustralianState = (typeof AUSTRALIAN_STATES)[number];

export const PROJECT_CATEGORIES = [
  "COMMERCIAL",
  "APARTMENTS",
  "EDUCATION",
  "HEALTH",
  "INDUSTRIAL",
  "CIVIL",
] as const;

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

export type Project = {
  id: string;
  name: string;
  description: string;
  suburb: string;
  state: AustralianState;
  category: ProjectCategory;
  // The "?" means optional: many projects don't publish a value.
  // Amounts are whole Australian dollars.
  estimatedValueMin?: number;
  estimatedValueMax?: number;
};
