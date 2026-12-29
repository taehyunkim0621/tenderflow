// A formal notice of a change to a published tender. A draft has no number or issue time.
export type Addendum = {
  id: string;
  number?: number;
  title: string;
  description: string;
  packageIds: string[]; // empty = the whole tender
  issuedAt?: string;
  updatedAt: string;
};
