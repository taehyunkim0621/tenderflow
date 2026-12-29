import type { CompanyDocumentType } from "@/lib/company-document-types";
import { createClient } from "@/lib/supabase/server";

export type CompanyDocument = {
  id: string;
  type: CompanyDocumentType;
  name: string;
  referenceNumber: string;
  insurer: string;
  nameInsured: string;
  sumInsured?: number;
  expiryDate?: string;
  replacesId?: string;
  fileName: string;
  url?: string; // a short-lived link to the private file
  updatedAt: string;
};

// Row level security returns only the caller's own company's documents and files.
export async function getCompanyDocuments(organisationId: string): Promise<CompanyDocument[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("company_documents")
    .select("*")
    .eq("organisation_id", organisationId)
    .order("created_at");
  if (error) throw new Error(`Could not load your documents: ${error.message}`);
  if (data.length === 0) return [];

  const links = await supabase.storage
    .from("company-documents")
    .createSignedUrls(data.map((row) => row.storage_path), 60 * 60);
  if (links.error) throw new Error(`Could not link your documents: ${links.error.message}`);

  return data.map((row) => ({
    id: row.id,
    type: row.document_type,
    name: row.name,
    referenceNumber: row.reference_number ?? "",
    insurer: row.insurer ?? "",
    nameInsured: row.name_insured ?? "",
    sumInsured: row.sum_insured ?? undefined,
    expiryDate: row.expiry_date ?? undefined,
    replacesId: row.replaces_id ?? undefined,
    fileName: row.file_name,
    url: links.data.find((link) => link.path === row.storage_path)?.signedUrl ?? undefined,
    updatedAt: row.updated_at,
  }));
}
