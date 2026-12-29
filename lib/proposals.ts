import { PROPOSAL_SECTIONS, type ProposalSection } from "@/lib/proposal-sections";
import { createClient } from "@/lib/supabase/server";

export type Proposal = {
  clientName: string;
  clientContact: string;
  clientAddress: string;
  sections: ProposalSection[]; // the included ones, in order
  proposalDate?: string; // "YYYY-MM-DD"; missing = the day the PDF is created
  validityDays: number;
  showSubcontractorValues: boolean;
  coverLetter: string;
  approach: string;
  jobNotes: string;
  personIds: string[];
  projectIds: string[];
  documentIds: string[];
  updatedAt?: string; // missing = never saved. The form sends it back.
};

// Row level security returns only the caller's own company's rows. A tender with nothing
// saved yet gets the starting values.
export async function getProposal(tenderId: string): Promise<Proposal> {
  const supabase = await createClient();
  const [proposal, people, projects, documents] = await Promise.all([
    supabase.from("proposals").select("*").eq("tender_id", tenderId).maybeSingle(),
    supabase.from("proposal_people").select("person_id").eq("tender_id", tenderId),
    supabase.from("proposal_projects").select("project_id").eq("tender_id", tenderId),
    supabase.from("proposal_documents").select("document_id").eq("tender_id", tenderId),
  ]);
  const failed = proposal.error ?? people.error ?? projects.error ?? documents.error;
  if (failed) throw new Error(`Could not load your proposal: ${failed.message}`);

  const row = proposal.data;
  return {
    clientName: row?.client_name ?? "",
    clientContact: row?.client_contact ?? "",
    clientAddress: row?.client_address ?? "",
    sections: row?.sections ?? [...PROPOSAL_SECTIONS],
    proposalDate: row?.proposal_date ?? undefined,
    validityDays: row?.validity_days ?? 90,
    showSubcontractorValues: row?.show_subcontractor_values ?? false,
    coverLetter: row?.cover_letter ?? "",
    approach: row?.approach ?? "",
    jobNotes: row?.job_notes ?? "",
    personIds: people.data!.map((link) => link.person_id),
    projectIds: projects.data!.map((link) => link.project_id),
    documentIds: documents.data!.map((link) => link.document_id),
    updatedAt: row?.updated_at ?? undefined,
  };
}
