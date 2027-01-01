import { createClient } from "@/lib/supabase/server";

// Row level security returns only the signed-in person's own rows, so neither query needs
// to filter by user.

export async function getUnreadCount(): Promise<number> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true }) // just count them
    .is("read_at", null);
  if (error) throw new Error(`Could not count notifications: ${error.message}`);
  return count ?? 0;
}

export type NotificationKind =
  | "ADDENDUM"
  | "INVITED"
  | "QUESTION_ASKED" // to head contractors
  | "QUESTION_ANSWERED"
  | "AWARDED"
  | "PLEASE_ACCEPT"
  | "NOT_SELECTED"
  | "AWARD_WITHDRAWN"
  | "TENDER_LOST"
  | "AWARD_ACCEPTED" // these two go to head contractors
  | "AWARD_DECLINED";

export type Notification = {
  id: string;
  kind: NotificationKind;
  createdAt: string;
  isRead: boolean;
  addendumNumber?: number; // addenda only
  addendumTitle?: string; // addenda only
  packageName?: string; // invitations and awards
  projectName: string;
  headContractorName: string;
  companyName?: string; // accept and decline only: the subcontractor who answered
};

type TenderNames = { project: { name: string }; head_contractor: { name: string } };

type NotificationRow = {
  id: string;
  kind: NotificationKind;
  created_at: string;
  read_at: string | null;
  // An addendum notification reaches its tender through the addendum; the others directly.
  addendum: { number: number; title: string; tender: TenderNames } | null;
  tender: TenderNames | null;
  package: { name: string } | null;
};

// The newest 50, which is plenty for now.
export async function getNotifications(): Promise<Notification[]> {
  const supabase = await createClient();
  const names = "project:projects ( name ), head_contractor:organisations!head_contractor_id ( name )";
  const { data, error } = await supabase
    .from("notifications")
    .select(
      `id, kind, created_at, read_at,
       addendum:addenda ( number, title, tender:tenders ( ${names} ) ),
       tender:tenders!tender_id ( ${names} ),
       package:trade_packages!trade_package_id ( name )`,
    )
    .order("created_at", { ascending: false })
    .limit(50)
    .overrideTypes<NotificationRow[], { merge: false }>();
  if (error) throw new Error(`Could not load notifications: ${error.message}`);

  // Head contractors cannot join to a subcontractor's record, so a database function
  // supplies the names. A "Map" looks up a value by key: here, notification id -> name.
  const companies = new Map<string, string>();
  if (data.some((row) => row.kind === "AWARD_ACCEPTED" || row.kind === "AWARD_DECLINED")) {
    const names = await supabase.rpc("list_my_answer_companies");
    if (names.error) throw new Error(`Could not load company names: ${names.error.message}`);
    for (const row of names.data as { notification_id: string; company_name: string }[]) {
      companies.set(row.notification_id, row.company_name);
    }
  }

  return data.map((row) => {
    const tender = (row.addendum?.tender ?? row.tender)!; // the database requires one
    return {
      id: row.id,
      kind: row.kind,
      createdAt: row.created_at,
      isRead: row.read_at !== null,
      addendumNumber: row.addendum?.number,
      addendumTitle: row.addendum?.title,
      packageName: row.package?.name,
      projectName: tender.project.name,
      headContractorName: tender.head_contractor.name,
      companyName: companies.get(row.id),
    };
  });
}
