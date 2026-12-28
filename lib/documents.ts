import { createClient } from "@/lib/supabase/server";
import type {
  DocumentCategory,
  DocumentRevision,
  DocumentWithRevisions,
} from "@/types/document";

type RevisionRow = {
  id: string;
  document_id: string;
  sequence: number;
  label: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  note: string | null;
  uploaded_at: string;
  withdrawn_at: string | null;
};

type DocumentRow = {
  id: string;
  tender_id: string;
  document_packages: { trade_package_id: string }[];
  title: string;
  document_number: string | null;
  category: DocumentCategory;
  created_at: string;
  updated_at: string;
  withdrawn_at: string | null;
  document_revisions: RevisionRow[];
};

// A tender's documents: all of them, and split into "for the whole tender" and "for one
// package". A document in two packages appears under both.
export type TenderDocuments = {
  all: DocumentWithRevisions[];
  tenderWide: DocumentWithRevisions[];
  byPackageId: Map<string, DocumentWithRevisions[]>;
};

// Loads every document of one tender with all its revisions, in a single request.
// Row level security hides documents of draft tenders. Note what we do NOT select:
// storage_path. The page never needs it, and the download route looks it up itself.
export async function getDocumentsForTender(tenderId: string): Promise<TenderDocuments> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("documents")
    .select(
      `id, tender_id, title, document_number, category, created_at, updated_at, withdrawn_at,
       document_packages ( trade_package_id ),
       document_revisions ( id, document_id, sequence, label, file_name, content_type, size_bytes, note, uploaded_at, withdrawn_at )`,
    )
    .eq("tender_id", tenderId)
    .order("category")
    .order("title")
    // The revisions inside each document, newest first.
    .order("sequence", { referencedTable: "document_revisions", ascending: false })
    .overrideTypes<DocumentRow[], { merge: false }>();

  if (error) throw new Error(`Could not load documents: ${error.message}`);

  const result: TenderDocuments = { all: [], tenderWide: [], byPackageId: new Map() };

  for (const row of data ?? []) {
    const revisions = row.document_revisions.map(toRevision); // newest first
    // "Current" is the newest that has not been withdrawn, as subcontractors see it. (They
    // never receive withdrawn ones; the head contractor does.)
    const current = revisions.find((revision) => !revision.withdrawnAt) ?? revisions[0];
    // A document with no visible revision has nothing to show or download yet.
    if (!current) continue;

    const document: DocumentWithRevisions = {
      id: row.id,
      tenderId: row.tender_id,
      packageIds: row.document_packages.map((link) => link.trade_package_id),
      title: row.title,
      documentNumber: row.document_number ?? undefined,
      category: row.category,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      withdrawnAt: row.withdrawn_at ?? undefined,
      current,
      earlier: revisions.filter((revision) => revision !== current),
    };

    result.all.push(document);
    if (document.packageIds.length === 0) result.tenderWide.push(document);
    for (const packageId of document.packageIds) {
      const list = result.byPackageId.get(packageId) ?? [];
      result.byPackageId.set(packageId, [...list, document]);
    }
  }
  return result;
}

function toRevision(row: RevisionRow): DocumentRevision {
  return {
    id: row.id,
    documentId: row.document_id,
    sequence: row.sequence,
    label: row.label,
    fileName: row.file_name,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    note: row.note ?? undefined,
    uploadedAt: row.uploaded_at,
    withdrawnAt: row.withdrawn_at ?? undefined,
  };
}
