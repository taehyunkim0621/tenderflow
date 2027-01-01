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

type TenderFilterBarProps = {
  filters: TenderFilters; // the values currently in the URL
};

const sortLabels: Record<SortOption, string> = {
  newest: "Newest",
  closing: "Closing soonest",
  value: "Highest value",
};

const fieldClass =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";

export function TenderFilterBar({ filters }: TenderFilterBarProps) {
  // What each field should show for this URL; "" is the "All ..." option.
  const values = {
    q: filters.q ?? "",
    status: filters.status ?? "open",
    state: filters.state ?? "",
    category: filters.category ?? "",
    trade: filters.trade ?? "",
    closingWithin: filters.closingWithin ?? "",
    minValue: filters.minValue ?? "",
    sort: filters.sort ?? "newest",
  };

  // How many of the foldable filters differ from their default. Sorting is not a filter.
  const activeCount = [
    values.status !== "open",
    values.state,
    values.category,
    values.trade,
    values.closingWithin,
    values.minValue,
  ].filter(Boolean).length; // Boolean drops the false and "" entries

  return (
    // On submit, Next.js puts the fields in the URL: /tenders?q=apex&state=VIC
    <AutoSubmitForm
      action="/tenders"
      values={values}
      className="grid gap-4 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="lg:col-span-2">
        <label htmlFor="q" className="mb-1 block text-sm text-muted">
          Search
        </label>
        <input
          id="q"
          name="q"
          type="search"
          placeholder="Project or head contractor"
          defaultValue={filters.q}
          className={fieldClass}
        />
      </div>

      <MoreFilters count={activeCount}>
        <div>
          <label htmlFor="status" className="mb-1 block text-sm text-muted">
            Status
          </label>
          <select
            id="status"
            name="status"
            defaultValue={filters.status ?? "open"}
            className={fieldClass}
          >
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="all">All</option>
          </select>
        </div>

        <div>
          <label htmlFor="state" className="mb-1 block text-sm text-muted">
            State
          </label>
          <select
            id="state"
            name="state"
            defaultValue={filters.state ?? ""}
            className={fieldClass}
          >
            <option value="">All states</option>
            {AUSTRALIAN_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="category" className="mb-1 block text-sm text-muted">
            Project type
          </label>
          <select
            id="category"
            name="category"
            defaultValue={filters.category ?? ""}
            className={fieldClass}
          >
            <option value="">All types</option>
            {Object.entries(categoryLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="trade" className="mb-1 block text-sm text-muted">
            Trade
          </label>
          <select
            id="trade"
            name="trade"
            defaultValue={filters.trade ?? ""}
            className={fieldClass}
          >
            <option value="">All trades</option>
            {Object.entries(tradeLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="closingWithin" className="mb-1 block text-sm text-muted">
            Closing
          </label>
          <select
            id="closingWithin"
            name="closingWithin"
            defaultValue={filters.closingWithin ?? ""}
            className={fieldClass}
          >
            <option value="">Any time</option>
            {CLOSING_WITHIN_DAYS.map((days) => (
              <option key={days} value={days}>
                Within {days} days
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="minValue" className="mb-1 block text-sm text-muted">
            Estimated value
          </label>
          <select
            id="minValue"
            name="minValue"
            defaultValue={filters.minValue ?? ""}
            className={fieldClass}
          >
            <option value="">Any value</option>
            {MIN_VALUE_MILLIONS.map((millions) => (
              <option key={millions} value={millions}>
                ${millions}M or more
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="sort" className="mb-1 block text-sm text-muted">
            Sort by
          </label>
          <select
            id="sort"
            name="sort"
            defaultValue={filters.sort ?? "newest"}
            className={fieldClass}
          >
            {Object.entries(sortLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </MoreFilters>

      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4">
        <ClearFiltersButton />
      </div>
    </AutoSubmitForm>
  );
}
