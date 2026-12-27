export type TenderStatus =
  | "DRAFT" // head contractor is still setting it up; subcontractors must not see it
  | "OPEN"
  | "CLOSED"
  | "AWARDED"
  | "CANCELLED";

export type Tender = {
  id: string;

  // Foreign keys: each one holds the `id` of a row in another list.
  projectId: string; // -> Project.id
  headContractorId: string; // -> Organisation.id (type HEAD_CONTRACTOR)

  status: TenderStatus;

  // Dates are ISO 8601 strings, e.g. "2027-01-22T17:00:00+11:00".
  opensAt: string;
  closesAt: string;
  extendedAt?: string; // a closing or quote due time was last moved later
};
