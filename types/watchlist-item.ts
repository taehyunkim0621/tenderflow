// One row means: "this subcontractor organisation has saved this tender".
// Un-saving deletes the row, so there is no status field.
export type WatchlistItem = {
  id: string;

  subcontractorId: string; // -> Organisation.id (type SUBCONTRACTOR)
  tenderId: string; // -> Tender.id

  savedAt: string; // ISO 8601 date-time
};
