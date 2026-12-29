"use client";

import { useState } from "react";
import { CompanyUploadForm } from "@/components/builder/CompanyUploadForm";
import { buttonClass, fieldClass, primaryClass } from "@/components/builder/fields";
import { COMPANY_DOCUMENT_TYPES, companyDocumentLabels, type CompanyDocumentType } from "@/lib/company-document-types";

// The one place to add a document. A client component because the browser has to remember
// whether the form is open and which type is chosen (the fields depend on it).
export function AddCompanyDocument({ missing }: {
  missing: CompanyDocumentType[]; // suggested types with nothing in them yet
}) {
  const [type, setType] = useState<CompanyDocumentType | null>(null); // null = closed

  return (
    <div className="mt-3">
      {type === null ? (
        <>
          <button type="button" className={primaryClass} onClick={() => setType(missing[0] ?? "OTHER")}>
            + Add document
          </button>
          {missing.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-muted">Not added yet:</span>
              {missing.map((t) => (
                <button key={t} type="button" onClick={() => setType(t)} className="rounded-full border border-dashed border-border px-3 py-1 hover:bg-surface-muted">
                  + {companyDocumentLabels[t]}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="rounded-md border border-primary p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <label className="block">
              <span className="mb-1 block text-muted">Type of document</span>
              <select value={type} onChange={(event) => setType(event.target.value as CompanyDocumentType)} className={fieldClass}>
                {COMPANY_DOCUMENT_TYPES.map((t) => (
                  <option key={t} value={t}>{t === "OTHER" ? "Something else" : companyDocumentLabels[t]}</option>
                ))}
              </select>
            </label>
            <button type="button" className={buttonClass} onClick={() => setType(null)}>Close</button>
          </div>
          {/* key: a different type starts the form again, with that type's fields. */}
          <CompanyUploadForm key={type} type={type} />
        </div>
      )}
    </div>
  );
}
