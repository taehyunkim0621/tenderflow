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

export type Notification = {
  id: string;
  createdAt: string;
  isRead: boolean;
  addendumNumber: number;
  addendumTitle: string;
  projectName: string;
  headContractorName: string;
};

type NotificationRow = {
  id: string;
  created_at: string;
  read_at: string | null;
  addendum: {
    number: number;
    title: string;
    tender: { project: { name: string }; head_contractor: { name: string } };
  };
};

// The newest 50, which is plenty for now.
export async function getNotifications(): Promise<Notification[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select(
      `id, created_at, read_at,
       addendum:addenda ( number, title,
         tender:tenders ( project:projects ( name ),
           head_contractor:organisations!head_contractor_id ( name ) ) )`,
    )
    .order("created_at", { ascending: false })
    .limit(50)
    .overrideTypes<NotificationRow[], { merge: false }>();
  if (error) throw new Error(`Could not load notifications: ${error.message}`);

  return data.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    isRead: row.read_at !== null,
    addendumNumber: row.addendum.number,
    addendumTitle: row.addendum.title,
    projectName: row.addendum.tender.project.name,
    headContractorName: row.addendum.tender.head_contractor.name,
  }));
}
