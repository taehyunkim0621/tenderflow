import { Field } from "@/components/builder/fields";
import { companyDocumentLabels, isInsurance, type CompanyDocumentType } from "@/lib/company-document-types";
import type { CompanyDocument } from "@/lib/company-documents";

// The details of a document, used to add, renew and correct one.
export function CompanyDocumentFields({ type, values }: {
  type: CompanyDocumentType;
  values?: Partial<CompanyDocument>;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Name" name="name" required maxLength={200}
        defaultValue={values?.name ?? (type === "OTHER" ? "" : companyDocumentLabels[type])} />
      <Field label="Policy or licence number" name="referenceNumber" maxLength={50} defaultValue={values?.referenceNumber} />
      {isInsurance(type) && (
        <>
          <Field label="Insurer" name="insurer" maxLength={200} defaultValue={values?.insurer} />
          <Field label="Name insured" name="nameInsured" maxLength={200} defaultValue={values?.nameInsured} />
          <Field label="Sum insured, $" name="sumInsured" inputMode="decimal" defaultValue={values?.sumInsured} />
        </>
      )}
      <Field label="Expiry date" name="expiryDate" type="date" defaultValue={values?.expiryDate} />
    </div>
  );
}
