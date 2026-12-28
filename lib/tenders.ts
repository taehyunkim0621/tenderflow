import { createClient } from "@/lib/supabase/server";
import { firstValue, pickAllowed, type RawParams } from "@/lib/search-params";
import type { Contact } from "@/types/contact";
import type { Organisation } from "@/types/organisation";
import {
  AUSTRALIAN_STATES,
  PROJECT_CATEGORIES,
  type AustralianState,
  type Project,
  type ProjectCategory,
} from "@/types/project";
import type { Tender, TenderStatus } from "@/types/tender";
import { TRADES, type Trade, type TradePackage } from "@/types/trade-package";

// A Tender plus the records it points to, ready for a page to display.
// "&" means "all of Tender's fields AND these extra ones".
export type TenderWithDetails = Tender & {
  project: Project;
  headContractor: Organisation;
  contact?: Contact; // the tender's main contact
  // Each package may name its own contact; if not, the tender's applies.
  tradePackages: (TradePackage & { contact?: Contact })[];
};

// The choices offered in the dropdowns. Kept as text because that is what the
// URL holds; they are turned into numbers when we filter.
export const CLOSING_WITHIN_DAYS = ["7", "14", "30"] as const;
export const MIN_VALUE_MILLIONS = ["10", "50", "100"] as const;

// The noticeboard's Status dropdown. Missing means "open".
export const STATUS_FILTERS = ["open", "closed", "all"] as const;

export const SORT_OPTIONS = ["newest", "closing", "value"] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

// Every filter is optional: a missing one means "don't filter on this".
export type TenderFilters = {
  q?: string; // search text
  status?: (typeof STATUS_FILTERS)[number];
  state?: AustralianState;
  category?: ProjectCategory;
  trade?: Trade;
  closingWithin?: (typeof CLOSING_WITHIN_DAYS)[number];
  minValue?: (typeof MIN_VALUE_MILLIONS)[number];
  sort?: SortOption; // missing means "newest"
};

// URL values are just text that anyone can type, so check them before use.
export function parseTenderFilters(params: RawParams): TenderFilters {
  return {
    q: firstValue(params.q)?.trim() || undefined,
    status: pickAllowed(STATUS_FILTERS, firstValue(params.status)),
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

  const status = filters.status ?? "open";
  // "all" keeps everything. Otherwise the tender must be open, or not, as asked.
  if (status !== "all" && isTenderOpen(tender, now) !== (status === "open")) return false;
  // A tender that has not opened yet is not "closed" either: it is listed under "All".
  if (status === "closed" && isNotYetOpen(tender, now)) return false;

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
function compareTenders(
  a: TenderWithDetails,
  b: TenderWithDetails,
  sort: SortOption,
  now: number,
) {
  switch (sort) {
    case "newest":
      return new Date(b.opensAt).getTime() - new Date(a.opensAt).getTime();
    case "closing": {
      // Open tenders first, soonest at the top; then finished ones, most recent first.
      const aOpen = isTenderOpen(a, now);
      if (aOpen !== isTenderOpen(b, now)) return aOpen ? -1 : 1;
      const difference = new Date(a.closesAt).getTime() - new Date(b.closesAt).getTime();
      return aOpen ? difference : -difference;
    }
    case "value": {
      // Highest first. Projects with no published value go last.
      const valueOf = (t: TenderWithDetails) =>
        t.project.estimatedValueMax ?? t.project.estimatedValueMin ?? -1;
      return valueOf(b) - valueOf(a);
    }
  }
}

// ---------------------------------------------------------------------------
// Loading from the database (Supabase)
// ---------------------------------------------------------------------------

type ContactRow = {
  id: string;
  name: string;
  job_title: string | null;
  email: string;
  phone: string | null;
};

// One query returns each tender with its project, head contractor and packages
// embedded. "project:projects(*)" means: follow the project_id link, and call the
// result "project". The database uses snake_case names, so we describe that shape here...
type TenderRow = {
  id: string;
  project_id: string;
  head_contractor_id: string;
  status: TenderStatus;
  opens_at: string;
  closes_at: string;
  extended_at: string | null;
  project: {
    id: string;
    name: string;
    description: string;
    suburb: string;
    state: AustralianState;
    category: ProjectCategory;
    estimated_value_min: number | null;
    estimated_value_max: number | null;
  };
  head_contractor: { id: string; name: string; type: Organisation["type"] };
  contact: ContactRow | null;
  trade_packages: {
    id: string;
    tender_id: string;
    name: string;
    trade: Trade;
    description: string;
    quote_due_at: string;
    content_updated_at?: string | null;
    documents_changed_at?: string | null;
    contact: ContactRow | null;
  }[];
};

const CONTACT_COLUMNS = "id, name, job_title, email, phone";

const TENDER_SELECT =
  "id, project_id, head_contractor_id, status, opens_at, closes_at, extended_at, " +
  "project:projects(*), head_contractor:organisations(id, name, type), " +
  `contact:contacts(${CONTACT_COLUMNS}), ` +
  `trade_packages(*, contact:contacts(${CONTACT_COLUMNS}))`;

// ...and this function converts it into the camelCase types the rest of the app uses.
// The database stores "no value" as null; our types leave the field out instead.
function toContact(row: ContactRow | null): Contact | undefined {
  if (!row) return undefined;
  return {
    id: row.id,
    name: row.name,
    jobTitle: row.job_title ?? undefined,
    email: row.email,
    phone: row.phone ?? undefined,
  };
}

function toTenderWithDetails(row: TenderRow): TenderWithDetails {
  const { project: p } = row;
  return {
    id: row.id,
    projectId: row.project_id,
    headContractorId: row.head_contractor_id,
    status: row.status,
    opensAt: row.opens_at,
    closesAt: row.closes_at,
    extendedAt: row.extended_at ?? undefined,
    project: {
      id: p.id,
      name: p.name,
      description: p.description,
      suburb: p.suburb,
      state: p.state,
      category: p.category,
      estimatedValueMin: p.estimated_value_min ?? undefined,
      estimatedValueMax: p.estimated_value_max ?? undefined,
    },
    headContractor: row.head_contractor,
    contact: toContact(row.contact),
    tradePackages: row.trade_packages.map((pkg) => ({
      id: pkg.id,
      tenderId: pkg.tender_id,
      name: pkg.name,
      trade: pkg.trade,
      description: pkg.description,
      quoteDueAt: pkg.quote_due_at,
      contentUpdatedAt: pkg.content_updated_at ?? undefined,
      documentsChangedAt: pkg.documents_changed_at ?? undefined,
      contact: toContact(pkg.contact),
    })),
  };
}

// What the noticeboard shows: published tenders that match the filters (open ones unless
// the Status filter says otherwise). Drafts are never listed, and the database also hides
// them from every signed-in user, whatever we ask for.
export async function getNoticeboardTenders(
  filters: TenderFilters,
  now: number, // current time in ms, used by the "closing within" filter
): Promise<TenderWithDetails[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tenders")
    .select(TENDER_SELECT)
    .neq("status", "DRAFT")
    .overrideTypes<TenderRow[], { merge: false }>();
  if (error) throw new Error(`Could not load tenders: ${error.message}`);

  // Filtering and sorting still happen here, in TypeScript: with a handful of
  // tenders that is simplest. Move them into the query when the list gets long.
  return data
    .map(toTenderWithDetails)
    .filter((tender) => matchesFilters(tender, filters, now))
    .sort((a, b) => compareTenders(a, b, filters.sort ?? "newest", now));
}

// A real id looks like 30000000-0000-4000-8000-000000000001. Anything else (a typo in
// the URL, an old mock id) can't match a row, and Postgres would complain about it.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One tender for its detail page, or undefined if it doesn't exist.
// Drafts are invisible to subcontractors: the database's row level security
// returns no row for them, exactly as if the tender did not exist.
export async function getTenderById(
  id: string,
): Promise<TenderWithDetails | undefined> {
  if (!UUID_PATTERN.test(id)) return undefined;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tenders")
    .select(TENDER_SELECT)
    .eq("id", id)
    .maybeSingle<TenderRow>();
  if (error) throw new Error(`Could not load tender: ${error.message}`);

  return data ? toTenderWithDetails(data) : undefined;
}

// Published as OPEN, but its opening time has not arrived yet.
export function isNotYetOpen(
  tender: Pick<Tender, "status" | "opensAt">,
  now: number,
): boolean {
  return tender.status === "OPEN" && new Date(tender.opensAt).getTime() > now;
}

// What a badge can say. "UPCOMING" is worked out from the dates, never stored.
export type ShownTenderStatus = TenderStatus | "UPCOMING";

// The status to SHOW: the stored one, corrected by the opening and closing times.
export function shownTenderStatus(
  tender: Pick<Tender, "status" | "opensAt" | "closesAt">,
  now: number,
): ShownTenderStatus {
  if (isNotYetOpen(tender, now)) return "UPCOMING";
  return tender.status === "OPEN" && !isTenderOpen(tender, now) ? "CLOSED" : tender.status;
}

// Warn about changed documents only while the company could still act on it: the package is
// taking responses, or will once the tender opens. Reopening a tender brings it back.
export function showsDocumentChange(
  tender: Pick<Tender, "status" | "opensAt" | "closesAt">,
  pkg: Pick<TradePackage, "quoteDueAt" | "documentsChangedAt">,
): boolean {
  if (!pkg.documentsChangedAt) return false;
  return (
    canRespondToPackage(tender, pkg) ||
    (isNotYetOpen(tender, Date.now()) && Date.parse(pkg.quoteDueAt) > Date.now())
  );
}

// What to show where the closing date goes. A cancelled or early-closed tender still has its
// original date, which would read as if it were still coming.
export function closingText(
  tender: Pick<Tender, "status" | "closesAt">,
  now: number,
  format: (isoDate: string) => string, // short or long date, chosen by the page
): string {
  if (tender.status === "CANCELLED") return "Cancelled";
  if (tender.status === "CLOSED" && Date.parse(tender.closesAt) > now) return "Closed early";
  return format(tender.closesAt);
}

// Is the tender still taking quotes? Its status stays "OPEN" after the closing time until
// someone changes it (nothing does that automatically), so the time must be checked too.
export function isTenderOpen(
  tender: Pick<Tender, "status" | "opensAt" | "closesAt">,
  now: number,
): boolean {
  return (
    tender.status === "OPEN" &&
    new Date(tender.opensAt).getTime() <= now &&
    new Date(tender.closesAt).getTime() > now
  );
}

// Can subcontractors still respond to this trade package (show interest, decline, quote)?
// All must hold: the tender is OPEN, it has opened and not closed, and the
// package's own quote due time has not passed (a package can be due before the tender closes).
// The page uses this to decide which buttons to show; the server actions use it to enforce it.
export function canRespondToPackage(
  tender: Pick<Tender, "status" | "opensAt" | "closesAt">,
  pkg: Pick<TradePackage, "quoteDueAt">,
): boolean {
  const now = Date.now();
  return isTenderOpen(tender, now) && new Date(pkg.quoteDueAt).getTime() > now;
}
