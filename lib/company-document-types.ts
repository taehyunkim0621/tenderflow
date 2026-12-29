// Shared by the server page and the browser form, so it imports nothing server-only.
export const COMPANY_DOCUMENT_TYPES = [
  "PUBLIC_LIABILITY", "WORKERS_COMPENSATION", "CONTRACT_WORKS", "MOTOR_VEHICLE",
  "BUILDER_LICENCE", "SAFETY_PLAN", "OTHER",
] as const;

export type CompanyDocumentType = (typeof COMPANY_DOCUMENT_TYPES)[number];

export const companyDocumentLabels: Record<CompanyDocumentType, string> = {
  PUBLIC_LIABILITY: "Public liability insurance",
  WORKERS_COMPENSATION: "Workers' compensation insurance",
  CONTRACT_WORKS: "Contract works insurance",
  MOTOR_VEHICLE: "Motor vehicle insurance",
  BUILDER_LICENCE: "Builder's licence",
  SAFETY_PLAN: "Safety management plan",
  OTHER: "Other documents",
};

// Only insurances have an insurer, a name insured and a sum insured.
export function isInsurance(type: CompanyDocumentType) {
  return !["BUILDER_LICENCE", "SAFETY_PLAN", "OTHER"].includes(type);
}

const WARNING_DAYS = 30;

// Worked out from the date, never stored. Dates are "YYYY-MM-DD", which compare as text.
export function expiryStatus(expiryDate: string | undefined, now: Date) {
  // "en-CA" writes a date as YYYY-MM-DD. Melbourne decides what day it is.
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Melbourne" });
  if (!expiryDate) return "current";
  if (expiryDate < day.format(now)) return "expired";
  const warnUpTo = day.format(new Date(now.getTime() + WARNING_DAYS * 24 * 60 * 60 * 1000));
  return expiryDate <= warnUpTo ? "expiring" : "current";
}
