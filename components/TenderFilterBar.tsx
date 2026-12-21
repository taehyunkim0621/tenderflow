import Form from "next/form";
import Link from "next/link";
import { categoryLabels, tradeLabels } from "@/lib/format";
import type { TenderFilters } from "@/lib/tenders";
import { AUSTRALIAN_STATES } from "@/types/project";

type TenderFilterBarProps = {
  filters: TenderFilters; // the values currently in the URL
};

const fieldClass =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";

export function TenderFilterBar({ filters }: TenderFilterBarProps) {
  return (
    // On submit, Next.js puts the fields in the URL: /tenders?q=apex&state=VIC
    <Form
      action="/tenders"
      className="grid gap-4 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5"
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

      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-5">
        <button
          type="submit"
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
        >
          Search
        </button>
        <Link href="/tenders" className="text-sm text-muted hover:text-foreground">
          Clear filters
        </Link>
      </div>
    </Form>
  );
}
