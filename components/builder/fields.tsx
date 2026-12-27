import type { InputHTMLAttributes } from "react";
import { categoryLabels, tradeLabels } from "@/lib/format";
import { AUSTRALIAN_STATES } from "@/types/project";

export const fieldClass = "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";
export const buttonClass =
  "rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted";
export const primaryClass =
  "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover";

// A labelled input. "...props" collects every other attribute (type, required, ...) and
// passes it straight to <input>. Wrapping the input in <label> connects them without ids.
export function Field({ label, ...props }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      <input className={fieldClass} {...props} />
    </label>
  );
}

function Select({ label, name, options, value }: {
  label: string;
  name: string;
  options: [value: string, label: string][];
  value?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      <select name={name} defaultValue={value ?? ""} required className={fieldClass}>
        <option value="" disabled>Choose…</option>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>{optionLabel}</option>
        ))}
      </select>
    </label>
  );
}

function Description({ label, value }: { label: string; value?: string }) {
  return (
    <label className="block sm:col-span-2">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      <textarea name="description" rows={3} defaultValue={value} className={fieldClass} />
    </label>
  );
}

type ProjectValues = {
  name?: string;
  description?: string;
  suburb?: string;
  state?: string;
  category?: string;
  estimatedValueMin?: number;
  estimatedValueMax?: number;
};

export function ProjectFields({ project = {} }: { project?: ProjectValues }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Project name" name="name" required maxLength={200} defaultValue={project.name} />
      <Field label="Suburb" name="suburb" required maxLength={100} defaultValue={project.suburb} />
      <Select label="State" name="state" value={project.state} options={AUSTRALIAN_STATES.map((s) => [s, s])} />
      <Select label="Project type" name="category" value={project.category} options={Object.entries(categoryLabels)} />
      <Field label="Public value from, $ (optional)" name="valueMin" inputMode="numeric" defaultValue={project.estimatedValueMin} />
      <Field label="Public value to, $ (optional)" name="valueMax" inputMode="numeric" defaultValue={project.estimatedValueMax} />
      <Description label="Description (optional)" value={project.description} />
    </div>
  );
}

// "opens" and "closes" are already in datetime-local form (see toMelbourneInput).
export function TenderTimeFields({ opens, closes, budget }: { opens?: string; closes?: string; budget?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Opens (Melbourne time)" name="opens" type="datetime-local" required defaultValue={opens} />
      <Field label="Closes (Melbourne time)" name="closes" type="datetime-local" required defaultValue={closes} />
      <Field label="Your budget, $ (private, optional)" name="budget" inputMode="numeric" defaultValue={budget} />
    </div>
  );
}

export function PackageFields({ pkg = {}, wordingOnly = false }: {
  pkg?: { name?: string; trade?: string; description?: string; quoteDue?: string };
  wordingOnly?: boolean; // a published package: trade and due time are locked
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Package name" name="name" required maxLength={200} defaultValue={pkg.name} />
      {!wordingOnly && (
        <>
          <Select label="Trade" name="trade" value={pkg.trade} options={Object.entries(tradeLabels)} />
          <Field label="Quotes due (Melbourne time)" name="quoteDue" type="datetime-local" required defaultValue={pkg.quoteDue} />
        </>
      )}
      <Description label="Scope of works (optional)" value={pkg.description} />
    </div>
  );
}
