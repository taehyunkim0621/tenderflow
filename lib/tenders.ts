import { organisations } from "@/lib/mock/organisations";
import { projects } from "@/lib/mock/projects";
import { tenders } from "@/lib/mock/tenders";
import { tradePackages } from "@/lib/mock/trade-packages";
import type { Organisation } from "@/types/organisation";
import {
  AUSTRALIAN_STATES,
  PROJECT_CATEGORIES,
  type AustralianState,
  type Project,
  type ProjectCategory,
} from "@/types/project";
import type { Tender } from "@/types/tender";
import { TRADES, type Trade, type TradePackage } from "@/types/trade-package";

// A Tender plus the records it points to, ready for a page to display.
// "&" means "all of Tender's fields AND these extra ones".
export type TenderWithDetails = Tender & {
  project: Project;
  headContractor: Organisation;
  tradePackages: TradePackage[];
};

// The choices offered in the dropdowns. Kept as text because that is what the
// URL holds; they are turned into numbers when we filter.
export const CLOSING_WITHIN_DAYS = ["7", "14", "30"] as const;
export const MIN_VALUE_MILLIONS = ["10", "50", "100"] as const;

export const SORT_OPTIONS = ["newest", "closing", "value"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

// Every filter is optional: a missing one means "don't filter on this".
export type TenderFilters = {
  q?: string; // search text
  state?: AustralianState;
  category?: ProjectCategory;
  trade?: Trade;
  closingWithin?: (typeof CLOSING_WITHIN_DAYS)[number];
  minValue?: (typeof MIN_VALUE_MILLIONS)[number];
  sort?: SortOption; // missing means "newest"
};

type RawParams = Record<string, string | string[] | undefined>;

// If a param appears twice (?q=a&q=b) Next.js gives an array; take the first.
function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// Returns the matching item from `allowed`, or undefined for anything else.
// Because it returns the item from the list, TypeScript knows its exact type.
function pickAllowed<T extends string>(
  allowed: readonly T[],
  value: string | undefined,
): T | undefined {
  return allowed.find((item) => item === value);
}

// URL values are just text that anyone can type, so check them before use.
export function parseTenderFilters(params: RawParams): TenderFilters {
  return {
    q: firstValue(params.q)?.trim() || undefined,
    state: pickAllowed(AUSTRALIAN_STATES, firstValue(params.state)),
    category: pickAllowed(PROJECT_CATEGORIES, firstValue(params.category)),
    trade: pickAllowed(TRADES, firstValue(params.trade)),
    closingWithin: pickAllowed(
      CLOSING_WITHIN_DAYS,
      firstValue(params.closingWithin),
    ),
    minValue: pickAllowed(MIN_VALUE_MILLIONS, firstValue(params.minValue)),
    sort: pickAllowed(SORT_OPTIONS, firstValue(params.sort)),
  };
}

function matchesFilters(
  tender: TenderWithDetails,
  filters: TenderFilters,
  now: number,
) {
  const { project, headContractor, tradePackages } = tender;

  if (filters.q) {
    const needle = filters.q.toLowerCase();
    const found =
      project.name.toLowerCase().includes(needle) ||
      headContractor.name.toLowerCase().includes(needle);
    if (!found) return false;
  }
  if (filters.state && project.state !== filters.state) return false;
  if (filters.category && project.category !== filters.category) return false;
  if (filters.trade && !tradePackages.some((pkg) => pkg.trade === filters.trade)) {
    return false;
  }
  if (filters.closingWithin) {
    const closesInMs = new Date(tender.closesAt).getTime() - now;
    if (closesInMs <= 0 || closesInMs > Number(filters.closingWithin) * DAY_MS) {
      return false;
    }
  }
  if (filters.minValue) {
    // Use the upper estimate, or the minimum if that's all that's published.
    const value = project.estimatedValueMax ?? project.estimatedValueMin;
    // No published value: we can't say it qualifies, so leave it out.
    if (value === undefined || value < Number(filters.minValue) * 1_000_000) {
      return false;
    }
  }
  return true;
}

// A sort comparator: given two tenders, a negative result puts `a` first,
// a positive result puts `b` first.
function compareTenders(a: TenderWithDetails, b: TenderWithDetails, sort: SortOption) {
  switch (sort) {
    case "newest":
      return new Date(b.opensAt).getTime() - new Date(a.opensAt).getTime();
    case "closing":
      return new Date(a.closesAt).getTime() - new Date(b.closesAt).getTime();
    case "value": {
      // Highest first. Projects with no published value go last.
      const valueOf = (t: TenderWithDetails) =>
        t.project.estimatedValueMax ?? t.project.estimatedValueMin ?? -1;
      return valueOf(b) - valueOf(a);
    }
  }
}

// Looks up the records a tender points to and bundles them with it.
function withDetails(tender: Tender): TenderWithDetails {
  const project = projects.find((p) => p.id === tender.projectId);
  const headContractor = organisations.find((o) => o.id === tender.headContractorId);

  // A missing record means the mock data is broken, so fail loudly.
  if (!project || !headContractor) {
    throw new Error(`Tender ${tender.id} points at a missing project or organisation`);
  }

  return {
    ...tender,
    project,
    headContractor,
    tradePackages: tradePackages.filter((pkg) => pkg.tenderId === tender.id),
  };
}

// What the noticeboard shows: tenders that are open for quotes.
// Drafts, closed, awarded and cancelled tenders are left out on purpose.
export async function getNoticeboardTenders(
  filters: TenderFilters,
  now: number, // current time in ms, used by the "closing within" filter
): Promise<TenderWithDetails[]> {
  return tenders
    .filter((tender) => tender.status === "OPEN")
    .map(withDetails)
    .filter((tender) => matchesFilters(tender, filters, now))
    .sort((a, b) => compareTenders(a, b, filters.sort ?? "newest"));
}

// One tender for its detail page, or undefined if it doesn't exist.
// Drafts are treated as "doesn't exist": a head contractor is still preparing
// them, so subcontractors must not be able to open one by guessing its URL.
export async function getTenderById(
  id: string,
): Promise<TenderWithDetails | undefined> {
  const tender = tenders.find((t) => t.id === id);
  if (!tender || tender.status === "DRAFT") return undefined;
  return withDetails(tender);
}
