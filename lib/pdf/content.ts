import type { BidTotals } from "@/lib/bid-totals";
import type { Bid } from "@/lib/bids";
import { textOn } from "@/lib/brand";
import type { CompanyProfile, KeyPerson, PastProject } from "@/lib/company";
import type { CompanyDocument } from "@/lib/company-documents";
import { formatCurrency, formatDate, tradeLabels } from "@/lib/format";
import type { Attachment } from "@/lib/pdf/attachments";
import type { ProposalSection } from "@/lib/proposal-sections";
import type { ProposalTemplate } from "@/lib/proposal-templates";
import type { Proposal, ProposalFile } from "@/lib/proposals";
import type { TradePackage } from "@/types/trade-package";

// Everything that will be printed, and NOTHING else. It is built on the server and handed to
// the browser, so margin, other costs and private notes must never be put in here.
export type ProposalContent = {
  companyName: string;
  companyLines: string[]; // ABN, address, phone, email: whichever are filled in
  signatory: string;
  projectName: string;
  place: string;
  client: { name: string; contact: string; address: string };
  date: string;
  validityDays: number;
  colour: string;
  textOnColour: string;
  logoUrl?: string;
  sections: ProposalSection[];
  template: ProposalTemplate;
  coverLetter: string;
  approach: string;
  price?: { excludingGst: string; gst: string; includingGst: string; inclusions: string; exclusions: string };
  team: { name: string; position: string; qualifications: string; experience: string }[];
  projects: { name: string; details: string; description: string }[];
  subcontractors: { trade: string; company: string; value?: string }[];
  insurances: { name: string; number: string; cover: string; expires: string }[];
  attachments: Attachment[]; // ticked certificates, then the proposal's files, in order
};

export function proposalContent({ companyName, profile, project, proposal, totals, bid, tradePackages, people, projects, documents, files, colour, logoUrl }: {
  companyName: string;
  profile: CompanyProfile;
  project: { name: string; suburb: string; state: string };
  proposal: Proposal;
  totals: BidTotals;
  bid: Bid;
  tradePackages: Pick<TradePackage, "id" | "trade">[];
  people: KeyPerson[];
  projects: PastProject[];
  documents: CompanyDocument[];
  files: ProposalFile[];
  colour: string;
  logoUrl?: string;
}): ProposalContent {
  const money = (amount: number) => formatCurrency(amount);
  return {
    companyName,
    companyLines: [
      profile.abn && `ABN ${profile.abn}`,
      profile.address,
      profile.phone,
      profile.email,
    ].filter(Boolean),
    signatory: profile.signatory,
    projectName: project.name,
    place: `${project.suburb} ${project.state}`,
    client: { name: proposal.clientName, contact: proposal.clientContact, address: proposal.clientAddress },
    date: formatDate(proposal.proposalDate ?? new Date().toISOString()),
    validityDays: proposal.validityDays,
    colour,
    textOnColour: textOn(colour),
    logoUrl,
    sections: proposal.sections,
    template: proposal.template,
    coverLetter: proposal.coverLetter,
    approach: proposal.approach,
    price:
      totals.price === undefined
        ? undefined
        : {
            excludingGst: money(totals.price),
            gst: money(totals.gst!),
            includingGst: money(totals.priceWithGst!),
            inclusions: bid.inclusions,
            exclusions: bid.exclusions,
          },
    team: people
      .filter((person) => proposal.personIds.includes(person.id))
      .map(({ name, position, qualifications, experience }) => ({ name, position, qualifications, experience })),
    projects: projects
      .filter((past) => proposal.projectIds.includes(past.id))
      .map((past) => ({
        name: past.name,
        details: [past.client, past.location, past.yearCompleted, past.value !== undefined && money(past.value)]
          .filter(Boolean)
          .join(" · "),
        description: past.description,
      })),
    // The companies whose quotes are in the price.
    subcontractors: totals.rows.flatMap(({ pkg, chosen }) => {
      if (!chosen || chosen.withdrawn) return [];
      const trade = tradePackages.find((t) => t.id === pkg.id)?.trade;
      return [{
        trade: trade ? tradeLabels[trade] : pkg.name,
        company: chosen.quote.companyName,
        value:
          proposal.showSubcontractorValues && chosen.price !== undefined ? money(chosen.price) : undefined,
      }];
    }),
    insurances: documents
      .filter((d) => proposal.documentIds.includes(d.id))
      .map((d) => ({
        name: d.name,
        number: d.referenceNumber,
        cover: d.sumInsured === undefined ? "" : money(d.sumInsured),
        expires: d.expiryDate ? formatDate(d.expiryDate) : "",
      })),
    // Attached even if the insurances summary section is unticked. A line with no file is
    // left out; the checks on the page say so.
    attachments: [
      ...documents.filter((d) => proposal.documentIds.includes(d.id)).map((d) => ({ title: d.name, url: d.url })),
      ...files.map((file) => ({ title: file.title, url: file.url })),
    ].filter((a): a is Attachment => Boolean(a.url)),
  };
}
