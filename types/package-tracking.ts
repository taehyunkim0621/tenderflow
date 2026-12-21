// Runtime lists (so we can check values later) + types built from them,
// the same pattern as AUSTRALIAN_STATES and TRADES.
//
// "Not reviewed" is NOT in this list: it means "no PackageTracking row exists".
export const PACKAGE_TRACKING_STATUSES = [
  "INTERESTED",
  "QUOTING",
  "QUOTED",
  "NOT_QUOTING",
] as const;

export type PackageTrackingStatus = (typeof PACKAGE_TRACKING_STATUSES)[number];

export const NOT_QUOTING_REASONS = [
  "TOO_BUSY",
  "OUTSIDE_SERVICE_AREA",
  "NOT_OUR_TRADE",
  "INSUFFICIENT_TIME",
  "PROJECT_NOT_SUITABLE",
  "OTHER",
] as const;

export type NotQuotingReason = (typeof NOT_QUOTING_REASONS)[number];

// One row means: "this subcontractor organisation is at this stage
// with this trade package".
export type PackageTracking = {
  id: string;

  subcontractorId: string; // -> Organisation.id (type SUBCONTRACTOR)
  tradePackageId: string; // -> TradePackage.id

  status: PackageTrackingStatus;

  // Only meaningful when status is "NOT_QUOTING", and even then optional.
  notQuotingReason?: NotQuotingReason;

  updatedAt: string; // ISO 8601 date-time of the last status change
};
