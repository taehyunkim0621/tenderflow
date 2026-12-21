export type AustralianState =
  | "NSW"
  | "VIC"
  | "QLD"
  | "WA"
  | "SA"
  | "TAS"
  | "ACT"
  | "NT";

export type ProjectCategory =
  | "COMMERCIAL"
  | "APARTMENTS"
  | "EDUCATION"
  | "HEALTH"
  | "INDUSTRIAL"
  | "CIVIL";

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
