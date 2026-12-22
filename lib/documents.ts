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
};

type DocumentRow = {
  id: string;
  tender_id: string;
  trade_package_id: string | null;
  title: string;
  document_number: string | null;
  category: DocumentCategory;
  created_at: string;
  document_revisions: RevisionRow[];
};

// A tender's documents, split into "for the whole tender" and "for one package".
export type TenderDocuments = {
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
      `id, tender_id, trade_package_id, title, document_number, category, created_at,
       document_revisions ( id, document_id, sequence, label, file_name, content_type, size_bytes, note, uploaded_at )`,
    )
    .eq("tender_id", tenderId)
    .order("category")
    .order("title")
    // The revisions inside each document, newest first.
    .order("sequence", { referencedTable: "document_revisions", ascending: false })
    .overrideTypes<DocumentRow[], { merge: false }>();

  if (error) throw new Error(`Could not load documents: ${error.message}`);

  const result: TenderDocuments = { tenderWide: [], byPackageId: new Map() };

  for (const row of data ?? []) {
    const [newest, ...older] = row.document_revisions.map(toRevision);
    // A document with no visible revision has nothing to show or download yet.
    if (!newest) continue;

    const document: DocumentWithRevisions = {
      id: row.id,
      tenderId: row.tender_id,
      tradePackageId: row.trade_package_id ?? undefined,
      title: row.title,
      documentNumber: row.document_number ?? undefined,
      category: row.category,
      createdAt: row.created_at,
      current: newest,
      earlier: older,
    };

    if (document.tradePackageId) {
      const list = result.byPackageId.get(document.tradePackageId) ?? [];
      result.byPackageId.set(document.tradePackageId, [...list, document]);
    } else {
      result.tenderWide.push(document);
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
  };
}
