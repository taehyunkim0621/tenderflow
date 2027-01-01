import type { MyTenderBucket } from "@/lib/my-tenders";
import type { DocumentCategory } from "@/types/document";
import type { NotQuotingReason } from "@/types/package-tracking";
import type { ProjectCategory } from "@/types/project";
import type { Trade } from "@/types/trade-package";

// Record<Key, Value> is an object with one entry for every Key.
// TypeScript will complain if we add a new Trade or category and forget its label.
export const tradeLabels: Record<Trade, string> = {
  ELECTRICAL: "Electrical",
  PLUMBING: "Plumbing",
  CONCRETE: "Concrete",
  CARPENTRY: "Carpentry",
  HVAC: "HVAC",
  PAINTING: "Painting",
  ROOFING: "Roofing",
  STEELWORK: "Steelwork",
  EARTHWORKS: "Earthworks",
};

export const categoryLabels: Record<ProjectCategory, string> = {
  COMMERCIAL: "Commercial",
  APARTMENTS: "Apartments",
  EDUCATION: "Education",
  HEALTH: "Health",
  INDUSTRIAL: "Industrial",
  CIVIL: "Civil",
};

export const myTenderBucketLabels: Record<MyTenderBucket, string> = {
  INVITED: "Invited",
  INTERESTED: "Interested",
  QUOTING: "Quoting",
  QUOTED: "Quoted",
  OFFERED: "To accept",
  AWARDED: "Awarded",
  NOT_AWARDED: "Not awarded",
  NOT_QUOTING: "Not quoting",
  CLOSED: "Closed",
};

export const notQuotingReasonLabels: Record<NotQuotingReason, string> = {
  TOO_BUSY: "Too busy",
  OUTSIDE_SERVICE_AREA: "Outside our service area",
  NOT_OUR_TRADE: "Not our trade",
  INSUFFICIENT_TIME: "Insufficient time",
  PROJECT_NOT_SUITABLE: "Project not suitable",
  OTHER: "Other",
};

function formatMillions(dollars: number): string {
  if (dollars < 1_000_000) return `$${dollars.toLocaleString("en-AU")}`;
  return `$${dollars / 1_000_000}M`;
}

// Handles a range, a minimum only, a maximum only, or nothing.
export function formatValueRange(min?: number, max?: number): string {
  if (min !== undefined && max !== undefined) {
    return `${formatMillions(min)} – ${formatMillions(max)}`;
  }
  if (min !== undefined) {
    return `${formatMillions(min)}+`;
  }
  if (max !== undefined) {
    return `Up to ${formatMillions(max)}`;
  }
  return "Value not published";
}

// "2026-12-23T17:00:00+11:00" -> "23 Dec 2026"
export function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Australia/Melbourne",
  });
}

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

// "Closing soon" is calculated, never stored. The caller passes in `now`
// so this function stays predictable and easy to test.
export function isClosingSoon(closesAt: string, now: number): boolean {
  const closesInMs = new Date(closesAt).getTime() - now;
  return closesInMs > 0 && closesInMs <= THREE_DAYS_MS;
}

// "2026-12-23T17:00:00+11:00" -> "23 Dec 2026, 5:00 pm AEDT"
export function formatDateTime(isoDate: string): string {
  const date = formatDate(isoDate);
  const time = new Date(isoDate).toLocaleTimeString("en-AU", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Australia/Melbourne",
    timeZoneName: "short", // "AEDT": tenders in other states are shown in Melbourne time
  });
  return `${date}, ${time}`;
}

const dollars = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });

// 485000 -> "$485,000.00"
export function formatCurrency(amount: number): string {
  return dollars.format(amount);
}

export const documentCategoryLabels: Record<DocumentCategory, string> = {
  DRAWING: "Drawing",
  SPECIFICATION: "Specification",
  SCHEDULE: "Schedule",
  ADDENDUM: "Addendum",
  SCOPE_OF_WORKS: "Scope of works",
  TENDER_FORM: "Tender form",
  OTHER: "Other",
};

// 1536 -> "1.5 KB"
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// An exact time -> the "2027-02-01T17:00" that <input type="datetime-local"> wants, as
// Melbourne clock time. The "sv-SE" (Swedish) locale happens to write dates in that order.
export function toMelbourneInput(isoDate: string): string {
  return new Date(isoDate)
    .toLocaleString("sv-SE", { timeZone: "Australia/Melbourne" })
    .slice(0, 16)
    .replace(" ", "T");
}

// "332 days", "1 day" or "Under a day": how long until a time that is still to come.
export function timeLeft(isoTime: string, now: number): string {
  const days = Math.floor((Date.parse(isoTime) - now) / (24 * 60 * 60 * 1000));
  return days < 1 ? "Under a day" : `${days} ${days === 1 ? "day" : "days"}`;
}
