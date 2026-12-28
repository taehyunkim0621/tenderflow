// The fixed list of trades. This is what the "trade" filter will use,
// so every package must pick one of these exactly.
export const TRADES = [
  "ELECTRICAL",
  "PLUMBING",
  "CONCRETE",
  "CARPENTRY",
  "HVAC",
  "PAINTING",
  "ROOFING",
  "STEELWORK",
  "EARTHWORKS",
] as const;

export type Trade = (typeof TRADES)[number];

export type TradePackage = {
  id: string;
  tenderId: string; // -> Tender.id (each package belongs to exactly one tender)

  name: string; // the specific title, e.g. "Hydraulics and Plumbing Services"
  trade: Trade; // the category, e.g. "PLUMBING"
  description: string;

  quoteDueAt: string; // ISO 8601 date-time; never later than the tender's closesAt
  documentsChangedAt?: string; // documents added, revised or withdrawn after publishing
  contentUpdatedAt?: string; // name or scope changed after publishing
};
