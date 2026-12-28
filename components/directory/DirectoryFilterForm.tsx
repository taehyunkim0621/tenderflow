import { AutoSubmitForm, ClearFiltersButton } from "@/components/AutoSubmitForm";
import { fieldClass } from "@/components/builder/fields";
import type { DirectoryFilters } from "@/lib/directory/queries";
import { tradeLabels } from "@/lib/format";
import { AUSTRALIAN_STATES } from "@/types/project";

// Used by the directory and by "invite to a package". The noticeboard's form puts the
// filters in the URL as soon as they change (after a short pause while typing). A new search
// has no "page", so it starts at page 1.
export function DirectoryFilterForm({ action, filters }: { action: string; filters: DirectoryFilters }) {
  return (
    <AutoSubmitForm
      action={action}
      values={{ trade: filters.trade ?? "", state: filters.state ?? "", q: filters.q ?? "" }}
      className="mt-6 flex flex-wrap items-end gap-3"
    >
      <label className="block">
        <span className="mb-1 block text-sm text-muted">Trade</span>
        <select name="trade" defaultValue={filters.trade ?? ""} className={fieldClass}>
          <option value="">Any trade</option>
          {Object.entries(tradeLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm text-muted">State</span>
        <select name="state" defaultValue={filters.state ?? ""} className={fieldClass}>
          <option value="">Any state</option>
          {AUSTRALIAN_STATES.map((state) => (
            <option key={state} value={state}>{state}</option>
          ))}
        </select>
      </label>
      <label className="block grow">
        <span className="mb-1 block text-sm text-muted">Company name</span>
        <input name="q" type="search" defaultValue={filters.q} maxLength={200} className={fieldClass} />
      </label>
      <ClearFiltersButton />
    </AutoSubmitForm>
  );
}
