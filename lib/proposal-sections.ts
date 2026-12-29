// The sections a proposal can include, in the default order. The names match the database.
// The cover page is always first, so it is not listed.
export const PROPOSAL_SECTIONS = [
  "COVER_LETTER",
  "PRICE",
  "TEAM",
  "PAST_PROJECTS",
  "APPROACH",
  "SUBCONTRACTORS",
  "INSURANCES",
] as const;

export type ProposalSection = (typeof PROPOSAL_SECTIONS)[number];

export const proposalSectionLabels: Record<ProposalSection, string> = {
  COVER_LETTER: "Cover letter",
  PRICE: "Price",
  TEAM: "Your project team",
  PAST_PROJECTS: "Relevant experience",
  APPROACH: "Our approach",
  SUBCONTRACTORS: "Proposed subcontractors",
  INSURANCES: "Insurances and licences",
};
