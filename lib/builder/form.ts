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

export function packageFields(formData: FormData) {
  return {
    p_name: requiredText(formData, "name", "package name", 200),
    p_trade: choice(formData, "trade", TRADES, "trade"),
    p_description: optionalText(formData, "description"),
    p_quote_due: dateTime(formData, "quoteDue", "quote due time"),
  };
}
