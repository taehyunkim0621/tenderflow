export const DOCUMENT_CATEGORIES = [
  "DRAWING",
  "SPECIFICATION",
  "SCHEDULE",
  "ADDENDUM",
  "SCOPE_OF_WORKS",
  "TENDER_FORM",
  "OTHER",
] as const;

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

// One uploaded version of a Document: revision "A", "B", "C" ...
// The file itself is in private storage. We deliberately do NOT carry its storage path
// here: the browser only ever gets the revision id, and the download route finds the file.
export type DocumentRevision = {
  id: string;
  documentId: string; // -> Document.id

  sequence: number; // 1, 2, 3 ... used for ordering; the highest is the current revision
  label: string; // what the head contractor calls it: "A", "B", "C", "P1" ...

  fileName: string;
  contentType: string; // e.g. "application/pdf"
  sizeBytes: number;
  note?: string; // e.g. "Updated fire alarm layout"
  uploadedAt: string; // ISO 8601 date-time
  withdrawnAt?: string; // hidden from subcontractors; only the head contractor still sees it
  addendumId?: string; // the addendum it arrived in, if any
};

// The stable thing, e.g. "Architectural Drawing, A101". Its versions are its revisions.
export type Document = {
  id: string;

  tenderId: string; // -> Tender.id
  // Empty = applies to the whole tender. Otherwise the packages it belongs to.
  packageIds: string[]; // -> TradePackage.id, through the document_packages table

  title: string;
  documentNumber?: string; // the head contractor's own reference, e.g. "A101"
  category: DocumentCategory;
  createdAt: string;
  withdrawnAt?: string; // every revision was withdrawn
  updatedAt: string; // the edit form sends this back, so a stale save is refused
};

// A Document together with its revisions, split the way the screen needs them.
export type DocumentWithRevisions = Document & {
  current: DocumentRevision; // the highest sequence
  earlier: DocumentRevision[]; // older ones, newest first (empty if there is only one revision)
};
