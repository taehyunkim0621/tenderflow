import { formatDate } from "@/lib/format";
import { proposalSectionLabels, type ProposalSection } from "@/lib/proposal-sections";

// What is on the form right now.
export type ProposalFormValues = {
  clientName: string;
  sections: ProposalSection[];
  coverLetter: string;
  approach: string;
  proposalDate: string; // "" = today
  validityDays: number;
  personIds: string[];
  projectIds: string[];
  documentIds: string[];
};

// What the form cannot change, loaded by the server.
export type ProposalFacts = {
  today: string; // "YYYY-MM-DD" in Melbourne
  hasPrice: boolean;
  priceWarnings: string[];
  documents: { id: string; name: string; expiryDate?: string; isOld: boolean }[];
  hasPeople: boolean; // are there any to tick at all?
  hasProjects: boolean;
  missingFiles: string[]; // titles of lines with no file
};

// How to drop a section instead of filling it.
const orUntick = (section: ProposalSection) => `, or untick “${proposalSectionLabels[section]}” under Sections.`;

// Everything worth a second look before sending. An empty list means all checks pass.
export function proposalChecks(values: ProposalFormValues, facts: ProposalFacts): string[] {
  // The last day the price is valid, as "YYYY-MM-DD".
  const end = new Date(`${values.proposalDate || facts.today}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + values.validityDays);
  const validUntil = end.toISOString().slice(0, 10);

  const chosen = facts.documents.filter((d) => values.documentIds.includes(d.id));
  const has = (section: ProposalSection) => values.sections.includes(section);
  return [
    !values.clientName.trim() && "No client name",
    !facts.hasPrice && "No margin set, so there is no price",
    ...facts.priceWarnings,
    ...chosen
      .filter((d) => d.expiryDate && d.expiryDate < validUntil)
      .map((d) => `${d.name} expires ${formatDate(d.expiryDate!)}, before your price does (${formatDate(validUntil)})`),
    ...chosen.filter((d) => d.isOld).map((d) => `${d.name} has been renewed. Tick the newer one`),
    has("COVER_LETTER") && !values.coverLetter.trim() && `The cover letter is empty. Write it${orUntick("COVER_LETTER")}`,
    has("APPROACH") && !values.approach.trim() && `Our approach is empty. Write it${orUntick("APPROACH")}`,
    has("TEAM") && values.personIds.length === 0 &&
      (facts.hasPeople ? `No one is ticked. Tick someone${orUntick("TEAM")}` : `You have no key people. Add some on your Company page${orUntick("TEAM")}`),
    has("PAST_PROJECTS") && values.projectIds.length === 0 &&
      (facts.hasProjects ? `No past projects are ticked. Tick some${orUntick("PAST_PROJECTS")}` : `You have no past projects. Add some on your Company page${orUntick("PAST_PROJECTS")}`),
    has("INSURANCES") && values.documentIds.length === 0 &&
      (facts.documents.length ? `No certificates are ticked. Tick some${orUntick("INSURANCES")}` : `You have no company documents. Add some on your Company page${orUntick("INSURANCES")}`),
    ...facts.missingFiles.map((title) => `${title} has no file`),
  ].filter((warning): warning is string => Boolean(warning));
}
