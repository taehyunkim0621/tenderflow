// One row means: "the head contractor sent this subcontractor an RFQ
// (request for quote) for this trade package".
//
// There is no status field on purpose. The subcontractor's response lives in
// PackageTracking: an invitation with no tracking row is still waiting for a reply.
export type PackageInvitation = {
  id: string;

  tradePackageId: string; // -> TradePackage.id
  subcontractorId: string; // -> Organisation.id (type SUBCONTRACTOR)

  invitedAt: string; // ISO 8601 date-time
};
