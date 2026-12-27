import { createClient } from "@/lib/supabase/server";
import { getTeamMembers } from "@/lib/team/queries";
import { getTenderById, type TenderWithDetails } from "@/lib/tenders";
import { isUuid } from "@/lib/uuid";
import type { Contact } from "@/types/contact";
import type { TenderStatus } from "@/types/tender";

// What the head contractor pages load. Row level security lets a head contractor see their
// own drafts, but also everyone's PUBLISHED tenders, so "mine" is always filtered here.

export type OwnTender = {
  id: string;
  projectName: string;
  status: TenderStatus;
  opensAt: string;
  closesAt: string;
  packageCount: number;
};

type OwnTenderRow = {
  id: string;
  status: TenderStatus;
  opens_at: string;
  closes_at: string;
  project: { name: string };
  trade_packages: { count: number }[];
};

export async function getOwnTenders(organisationId: string): Promise<OwnTender[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tenders")
    // "trade_packages(count)" asks for the number of packages, not the packages.
    .select("id, status, opens_at, closes_at, project:projects(name), trade_packages(count)")
    .eq("head_contractor_id", organisationId)
    .order("closes_at")
    .overrideTypes<OwnTenderRow[], { merge: false }>();
  if (error) throw new Error(`Could not load your tenders: ${error.message}`);

  return data
    .map((row) => ({
      id: row.id,
      projectName: row.project.name,
      status: row.status,
      opensAt: row.opens_at,
      closesAt: row.closes_at,
      packageCount: row.trade_packages[0]?.count ?? 0,
    }))
    // Drafts first; otherwise the closing-time order above is kept.
    .sort((a, b) => Number(b.status === "DRAFT") - Number(a.status === "DRAFT"));
}

export type OwnTenderDetails = {
  tender: TenderWithDetails;
  estimatedBudget?: number; // private to the head contractor
  canEditProject: boolean;
  createdBy?: string; // a colleague's email; missing if not recorded or they have left
  contacts: Pick<Contact, "id" | "name" | "email">[]; // the company's own
  // When each record last changed. Edit forms send it back so a stale save is refused.
  versions: { tender: string; project: string; packages: Map<string, string> };
};

// One of the company's own tenders, or undefined (also for other builders' tenders).
export async function getOwnTender(
  organisationId: string,
  tenderId: string,
): Promise<OwnTenderDetails | undefined> {
  if (!isUuid(tenderId)) return undefined;
  const tender = await getTenderById(tenderId);
  if (!tender || tender.headContractorId !== organisationId) return undefined;

  const supabase = await createClient();
  const [details, project, published, own, packages, contacts, team] = await Promise.all([
    supabase
      .from("tender_private_details")
      .select("estimated_budget, created_by_user_id")
      .eq("tender_id", tenderId)
      .maybeSingle(),
    supabase
      .from("projects")
      .select("created_by_organisation_id, updated_at")
      .eq("id", tender.projectId)
      .single(),
    supabase
      .from("tenders")
      .select("id", { count: "exact", head: true }) // just count them
      .eq("project_id", tender.projectId)
      .neq("status", "DRAFT"),
    // Read here, not in getTenderById: only head contractor pages need the versions.
    supabase.from("tenders").select("updated_at").eq("id", tenderId).single(),
    supabase.from("trade_packages").select("id, updated_at").eq("tender_id", tenderId),
    supabase
      .from("contacts")
      .select("id, name, email")
      .eq("organisation_id", organisationId)
      .order("name"),
    getTeamMembers(),
  ]);
  const failed =
    details.error ??
    project.error ??
    published.error ??
    own.error ??
    packages.error ??
    contacts.error;
  if (failed) throw new Error(`Could not load the tender: ${failed.message}`);

  return {
    tender,
    estimatedBudget: details.data?.estimated_budget ?? undefined,
    // Decides what to SHOW. update_project checks the same rule in the database.
    canEditProject:
      project.data?.created_by_organisation_id === organisationId && published.count === 0,
    createdBy: team.find((member) => member.userId === details.data?.created_by_user_id)?.email,
    contacts: contacts.data!,
    versions: {
      tender: own.data!.updated_at,
      project: project.data!.updated_at,
      packages: new Map(packages.data!.map((row) => [row.id, row.updated_at])),
    },
  };
}

export type ProjectChoice = { id: string; name: string; suburb: string };

// Projects a new tender can be attached to: ones this company created, or ones that already
// have a published tender, minus those it is already tendering.
export async function getProjectChoices(organisationId: string): Promise<ProjectChoice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, suburb, created_by_organisation_id, tenders(head_contractor_id, status)")
    .order("name")
    .overrideTypes<
      (ProjectChoice & {
        created_by_organisation_id: string | null;
        tenders: { head_contractor_id: string; status: TenderStatus }[];
      })[],
      { merge: false }
    >();
  if (error) throw new Error(`Could not load projects: ${error.message}`);

  return data
    .filter(
      (project) =>
        !project.tenders.some((t) => t.head_contractor_id === organisationId) &&
        (project.created_by_organisation_id === organisationId ||
          project.tenders.some((t) => t.status !== "DRAFT")),
    )
    .map(({ id, name, suburb }) => ({ id, name, suburb }));
}
