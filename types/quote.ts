export const QUOTE_STATUSES = ["DRAFT", "SUBMITTED", "WITHDRAWN"] as const;

export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

// One price submission (or draft of one) from an organisation for a trade package.
// PackageTracking says where the organisation is with the package;
// Quote says what it actually sent. There can be many Quotes per package (revisions).
export type QuoteAttachment = {
  id: string;
  fileName: string;
  sizeBytes: number;
};

export type Quote = {
  id: string;

  organisationId: string; // -> Organisation.id (type SUBCONTRACTOR)
  tradePackageId: string; // -> TradePackage.id

  status: QuoteStatus;

  amount?: number; // dollars; optional (the quote may have been priced outside TenderFlow)
  notes?: string; // internal only; optional
  attachments: QuoteAttachment[];

  // Set when the quote is submitted and kept if it is later withdrawn. Missing for a DRAFT.
  submittedAt?: string; // ISO 8601 date-time
  // "My price still stands": covers the addenda issued up to then.
  confirmedAt?: string;
  createdAt: string;
  updatedAt: string; // changes on every edit; used to spot a colleague's change
};
