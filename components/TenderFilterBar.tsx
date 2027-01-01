import { AutoSubmitForm, ClearFiltersButton } from "@/components/AutoSubmitForm";
import { MoreFilters } from "@/components/MoreFilters";
import { categoryLabels, tradeLabels } from "@/lib/format";
import {
  CLOSING_WITHIN_DAYS,
  MIN_VALUE_MILLIONS,
  type SortOption,
  type TenderFilters,
} from "@/lib/tenders";
import { AUSTRALIAN_STATES } from "@/types/project";
import { fieldClass } from "@/components/styles";

type TenderFilterBarProps = {
  filters: TenderFilters; // the values currently in the URL
  count: number; // how many tenders matched
};

// The first one is the default, which "Clear filters" goes back to.
const sortLabels: Record<SortOption, string> = {
  closing: "Closing soonest",
  newest: "Newest",
  value: "Highest value",
};

export function TenderFilterBar({ filters, count }: TenderFilterBarProps) {
  // What each field should show for this URL; "" is the "All ..." option.
  const values = {
    q: filters.q ?? "",
    status: filters.status ?? "open",
    state: filters.state ?? "",
    category: filters.category ?? "",
    trade: filters.trade ?? "",
    closingWithin: filters.closingWithin ?? "",
    minValue: filters.minValue ?? "",
    sort: filters.sort ?? "closing",
  };

  // How many of the folded-away filters differ from their default.
  const foldedCount = [
    values.status !== "open",
    values.category,
    values.closingWithin,
    values.minValue,
  ].filter(Boolean).length; // Boolean drops the false and "" entries
  const filtered = foldedCount > 0 || Boolean(values.q || values.state || values.trade);

  return (
    // On submit, Next.js puts the fields in the URL: /tenders?q=apex&state=VIC
    <AutoSubmitForm action="/tenders" values={values} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-auto sm:flex-1">
          <label htmlFor="q" className="sr-only">Search</label>
          <input
            id="q"
            name="q"
            type="search"
            placeholder="Project or head contractor"
            defaultValue={filters.q}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="trade" className="sr-only">Trade</label>
          <select id="trade" name="trade" defaultValue={filters.trade ?? ""} className={fieldClass}>
            <option value="">All trades</option>
            {Object.entries(tradeLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="state" className="sr-only">State</label>
          <select id="state" name="state" defaultValue={filters.state ?? ""} className={fieldClass}>
            <option value="">All states</option>
            {AUSTRALIAN_STATES.map((state) => (
              <option key={state} value={state}>{state}</option>
            ))}
          </select>
        </div>
        <MoreFilters count={foldedCount}>
        <div>
          <label htmlFor="status" className="mb-1 block text-sm text-muted">
            Status
          </label>
          <select id="status" name="status" defaultValue={filters.status ?? "open"} className={fieldClass}>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="all">All</option>
          </select>
        </div>
        <div>
          <label htmlFor="category" className="mb-1 block text-sm text-muted">
            Project type
          </label>
          <select id="category" name="category" defaultValue={filters.category ?? ""} className={fieldClass}>
            <option value="">All types</option>
            {Object.entries(categoryLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="closingWithin" className="mb-1 block text-sm text-muted">
            Closing
          </label>
          <select id="closingWithin" name="closingWithin" defaultValue={filters.closingWithin ?? ""} className={fieldClass}>
            <option value="">Any time</option>
            {CLOSING_WITHIN_DAYS.map((days) => (
              <option key={days} value={days}>Within {days} days</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="minValue" className="mb-1 block text-sm text-muted">
            Estimated value
          </label>
          <select id="minValue" name="minValue" defaultValue={filters.minValue ?? ""} className={fieldClass}>
            <option value="">Any value</option>
            {MIN_VALUE_MILLIONS.map((millions) => (
              <option key={millions} value={millions}>${millions}M or more</option>
            ))}
          </select>
        </div>
        </MoreFilters>
      </div>

      {/* The count and the sort order sit together, just above the list. */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <p className="flex flex-wrap items-center gap-3">
          <span>
            {count === 1 ? "1 tender" : `${count} tenders`}
            {values.status === "open" && " · open only"}
          </span>
          {filtered && <ClearFiltersButton />}
        </p>
        <label className="flex items-center gap-2">
          Sort
          <select name="sort" defaultValue={filters.sort ?? "closing"} className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground">
            {Object.entries(sortLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </label>
      </div>
    </AutoSubmitForm>
  );
}
