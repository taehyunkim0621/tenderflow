// The designs a proposal can use. All print the same information; only the layout differs.
export const PROPOSAL_TEMPLATES = ["CLASSIC", "COMPACT", "FORMAL"] as const;

export type ProposalTemplate = (typeof PROPOSAL_TEMPLATES)[number];

// "Record<ProposalTemplate, ...>" makes TypeScript insist that every design has an entry.
export const proposalTemplates: Record<ProposalTemplate, {
  label: string;
  hint: string;
  cover: "full" | "band" | "centred";
  newPageEachSection: boolean;
  numberedHeadings: boolean;
}> = {
  CLASSIC: {
    label: "Classic",
    hint: "A cover in your colour. Each section starts a new page.",
    cover: "full", newPageEachSection: true, numberedHeadings: false,
  },
  COMPACT: {
    label: "Compact",
    hint: "A colour band, then sections follow on. Fewest pages.",
    cover: "band", newPageEachSection: false, numberedHeadings: false,
  },
  FORMAL: {
    label: "Formal",
    hint: "A white cover and numbered headings. Easy to print.",
    cover: "centred", newPageEachSection: true, numberedHeadings: true,
  },
};
