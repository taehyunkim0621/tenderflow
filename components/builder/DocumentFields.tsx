import { Field } from "@/components/builder/fields";
import { documentCategoryLabels } from "@/lib/format";
import { fieldClass } from "@/components/styles";

// Used by the upload form and the edit form. No "use client": it has no state of its own,
// so it works inside either a server or a client component.
export function DocumentFields({ doc = {} }: {
  doc?: { title?: string; category?: string; documentNumber?: string };
}) {
  return (
    <>
      <Field label="Title" name="title" required maxLength={200} defaultValue={doc.title} />
      <label className="block">
        <span className="mb-1 block text-sm text-muted">Category</span>
        <select name="category" required defaultValue={doc.category ?? ""} className={fieldClass}>
          <option value="" disabled>Choose…</option>
          {Object.entries(documentCategoryLabels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>
      <Field label="Document number (optional)" name="documentNumber" maxLength={50} defaultValue={doc.documentNumber} />
    </>
  );
}

// One tick box per trade package. Every ticked box is sent as another "packageId".
export function PackageChecks({ packages, selected = [] }: {
  packages: { id: string; name: string }[];
  selected?: string[];
}) {
  if (packages.length === 0) {
    return (
      <p className="text-sm text-muted">
        This applies to the whole tender. Add a trade package to assign documents to it.
      </p>
    );
  }
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-muted">Trade packages (tick none for the whole tender)</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {packages.map((pkg) => (
          <label key={pkg.id} className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name="packageId" value={pkg.id} defaultChecked={selected.includes(pkg.id)} />
            {pkg.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
