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

// Every filter is optional: a missing one means "don't filter on this".
export type TenderFilters = {
  q?: string; // search text
  state?: AustralianState;
  category?: ProjectCategory;
  trade?: Trade;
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
  };
}

function matchesFilters(tender: TenderWithDetails, filters: TenderFilters) {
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
  return true;
}

// What the noticeboard shows: tenders that are open for quotes.
// Drafts, closed, awarded and cancelled tenders are left out on purpose.
export async function getNoticeboardTenders(
  filters: TenderFilters = {},
): Promise<TenderWithDetails[]> {
  return tenders
    .filter((tender) => tender.status === "OPEN")
    .map((tender) => {
      const project = projects.find((p) => p.id === tender.projectId);
      const headContractor = organisations.find(
        (o) => o.id === tender.headContractorId,
      );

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
    })
    .filter((tender) => matchesFilters(tender, filters));
}
