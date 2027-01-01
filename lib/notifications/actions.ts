"use server";

import { redirect } from "next/navigation";
import { getCurrentOrganisation } from "@/lib/current-organisation";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

// Mark as read, then go to the page that fits the kind of company. A form (POST) rather than a link, because Next.js
// may load links ahead of time, which would mark things read that nobody opened.
export async function openNotification(formData: FormData) {
  const organisation = await getCurrentOrganisation(); // signed-out people are sent away
  const id = formData.get("notificationId");
  if (!isUuid(id)) throw new Error("Invalid notificationId.");

  const supabase = await createClient();
  // A new question is answered on the tender page; award answers are on the result page.
  const { data: note } = await supabase.from("notifications").select("kind").eq("id", id).maybeSingle();
  const { data, error } = await supabase.rpc("open_notification", { p_notification_id: id });
  if (error) throw new Error(`Could not open the notification: ${error.message}`);
  // The database has already checked that the notification is this person's own.
  redirect(
    organisation.type === "HEAD_CONTRACTOR"
      ? `/builder/tenders/${data}${note?.kind === "QUESTION_ASKED" ? "?tab=questions" : "/result"}`
      : `/tenders/${data}`,
  );
}
