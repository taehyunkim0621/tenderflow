import { isValidAbn, isValidAcn } from "@/lib/business-numbers";
import { PROPOSAL_SECTIONS } from "@/lib/proposal-sections";
import { PROPOSAL_TEMPLATES } from "@/lib/proposal-templates";
import { isUuid } from "@/lib/uuid";
import { AUSTRALIAN_STATES, PROJECT_CATEGORIES } from "@/types/project";
import { TRADES } from "@/types/trade-package";

// Reading and checking the head contractor forms. Every value comes from the browser, so it
// is untrusted. A "FormError" carries a message that is safe to show the user.
export class FormError extends Error {}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function requiredText(formData: FormData, name: string, label: string, max: number) {
  const value = text(formData, name);
  if (!value) throw new FormError(`Enter the ${label}.`);
  if (value.length > max) throw new FormError(`The ${label} must be ${max} characters or fewer.`);
  return value;
}

export function optionalText(formData: FormData, name: string) {
  return text(formData, name);
}

// "$12,500,000" -> 12500000; "" -> null.
export function optionalDollars(formData: FormData, name: string, label: string) {
  const cleaned = text(formData, name).replace(/[\s$,]/g, "");
  if (!cleaned) return null;
  if (!/^\d{1,13}$/.test(cleaned)) {
    throw new FormError(`Enter the ${label} in whole dollars, like 12500000.`);
  }
  return Number(cleaned);
}

// A price typed from a quote's files: "$485,000.50" -> "485000.50"; "" -> null. Kept as text
// so cents are never rounded.
export function optionalAmount(formData: FormData, name: string) {
  const cleaned = text(formData, name).replace(/[\s$,]/g, "");
  if (!cleaned) return null;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(cleaned) || Number(cleaned) === 0) {
    throw new FormError("Enter the amount as a number above zero, like 485000.50.");
  }
  return cleaned;
}

// "12.5" or "12.5%" -> "12.5"; "" -> null.
export function optionalPercent(formData: FormData, name: string) {
  const cleaned = text(formData, name).replace(/[\s%]/g, "");
  if (!cleaned) return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(cleaned) || Number(cleaned) > 100) {
    throw new FormError("Enter the margin as a percentage from 0 to 100, like 10 or 12.5.");
  }
  return cleaned;
}

// The value of <input type="datetime-local">: "2027-02-01T17:00", with no time zone. It is
// passed on as written; the database reads it as Melbourne time.
export function dateTime(formData: FormData, name: string, label: string) {
  const value = text(formData, name);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new FormError(`Enter the ${label}.`);
  return value;
}

function choice<T extends string>(formData: FormData, name: string, allowed: readonly T[], label: string): T {
  const match = allowed.find((item) => item === text(formData, name));
  if (!match) throw new FormError(`Choose the ${label}.`);
  return match;
}

// An id from a hidden field. A bad one is a forged request, not a typing mistake.
export function id(formData: FormData, name: string): string {
  const value = formData.get(name);
  if (!isUuid(value)) throw new Error(`Invalid ${name}.`);
  return value;
}

// The project fields, shared by "create" and "edit", named as the database functions expect.
export function projectFields(formData: FormData) {
  const min = optionalDollars(formData, "valueMin", "minimum value");
  const max = optionalDollars(formData, "valueMax", "maximum value");
  if (min !== null && max !== null && min > max) {
    throw new FormError("The minimum value is larger than the maximum.");
  }
  return {
    p_name: requiredText(formData, "name", "project name", 200),
    p_description: optionalText(formData, "description"),
    p_suburb: requiredText(formData, "suburb", "suburb", 100),
    p_state: choice(formData, "state", AUSTRALIAN_STATES, "state"),
    p_category: choice(formData, "category", PROJECT_CATEGORIES, "project type"),
    p_value_min: min,
    p_value_max: max,
  };
}

// The only parts of a package that can change once it is published.
export function wordingFields(formData: FormData) {
  return {
    p_name: requiredText(formData, "name", "package name", 200),
    p_description: optionalText(formData, "description"),
  };
}

export function packageFields(formData: FormData) {
  return {
    p_name: requiredText(formData, "name", "package name", 200),
    p_trade: choice(formData, "trade", TRADES, "trade"),
    p_description: optionalText(formData, "description"),
    p_quote_due: dateTime(formData, "quoteDue", "quote due time"),
  };
}

// An addendum draft. No package ticked = the whole tender.
export function addendumFields(formData: FormData) {
  const packageIds = formData.getAll("packageId");
  if (!packageIds.every(isUuid)) throw new Error("Invalid packageId.");
  return {
    p_title: requiredText(formData, "title", "title", 200),
    p_description: requiredText(formData, "description", "description", 5000),
    p_package_ids: packageIds,
  };
}

// An existing contact, or the details of a new one. The same rules as the contacts table,
// checked here so the message can say which box is wrong.
export function contactFields(formData: FormData) {
  if (formData.get("contactId") !== "new") return { p_contact_id: id(formData, "contactId") };

  const email = requiredText(formData, "contactEmail", "contact's email", 320);
  if (!/^[^@\s?&]+@[^@\s?&]+$/.test(email)) throw new FormError("Enter a valid email address.");
  const phone = optionalText(formData, "contactPhone");
  if (phone && !/^\+?[0-9 ()-]{6,30}$/.test(phone)) {
    throw new FormError("Enter the phone number using digits, spaces, brackets or dashes.");
  }
  const jobTitle = optionalText(formData, "contactJobTitle");
  if (jobTitle.length > 100) throw new FormError("The job title must be 100 characters or fewer.");
  return {
    p_name: requiredText(formData, "contactName", "contact's name", 200),
    p_email: email,
    p_job_title: jobTitle,
    p_phone: phone,
  };
}

// "89 000 000 019" -> "89000000019"; "" -> "".
function businessNumber(
  formData: FormData, name: string, label: string, digits: number,
  isValid: (value: string) => boolean,
) {
  const cleaned = text(formData, name).replace(/\s/g, "");
  if (cleaned && !new RegExp(`^\\d{${digits}}$`).test(cleaned)) {
    throw new FormError(`The ${label} has ${digits} digits.`);
  }
  if (cleaned && !isValid(cleaned)) {
    throw new FormError(`That is not a real ${label}. Check the digits.`);
  }
  return cleaned;
}

// The same rules as the company_profiles table, so the message can say which box is wrong.
export function companyFields(formData: FormData) {
  const email = text(formData, "email");
  if (email && !/^[^@\s?&]+@[^@\s?&]+$/.test(email)) throw new FormError("Enter a valid email address.");
  const phone = text(formData, "phone");
  if (phone && !/^\+?[0-9 ()-]{6,30}$/.test(phone)) {
    throw new FormError("Enter the phone number using digits, spaces, brackets or dashes.");
  }
  return {
    p_abn: businessNumber(formData, "abn", "ABN", 11, isValidAbn),
    p_acn: businessNumber(formData, "acn", "ACN", 9, isValidAcn),
    p_address: text(formData, "address"),
    p_phone: phone,
    p_email: email,
    p_directors: text(formData, "directors"),
    p_signatory: text(formData, "signatory"),
  };
}

// Everything on the proposal page, named as save_proposal expects.
export function proposalFields(formData: FormData) {
  const limited = (name: string, label: string, max: number) => {
    const value = text(formData, name);
    if (value.length > max) throw new FormError(`The ${label} must be ${max} characters or fewer.`);
    return value;
  };
  // A list of ticked boxes that share one name.
  const ticked = (name: string) => {
    const values = formData.getAll(name).map(String);
    if (!values.every(isUuid)) throw new FormError("Reload the page and try again.");
    return values;
  };
  const date = text(formData, "proposalDate");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new FormError("Enter a valid date.");
  const days = text(formData, "validityDays");
  if (!/^\d{1,3}$/.test(days) || Number(days) < 1 || Number(days) > 365) {
    throw new FormError("The price can stay valid for 1 to 365 days.");
  }
  if (!(PROPOSAL_TEMPLATES as readonly string[]).includes(String(formData.get("template")))) {
    throw new FormError("Choose a template.");
  }
  const sections = formData.getAll("section").map(String);
  if (!sections.every((s) => (PROPOSAL_SECTIONS as readonly string[]).includes(s))) {
    throw new FormError("Reload the page and try again.");
  }
  return {
    p_client_name: limited("clientName", "client name", 200),
    p_client_contact: limited("clientContact", "contact person", 200),
    p_client_address: limited("clientAddress", "client address", 500),
    p_sections: sections,
    p_template: String(formData.get("template")),
    p_proposal_date: date || null,
    p_validity_days: Number(days),
    p_show_values: formData.has("showValues"),
    p_cover_letter: limited("coverLetter", "cover letter", 5000),
    p_approach: limited("approach", "approach", 10000),
    p_job_notes: limited("jobNotes", "notes", 5000),
    p_person_ids: ticked("personId"),
    p_project_ids: ticked("projectId"),
    p_document_ids: ticked("documentId"),
  };
}

