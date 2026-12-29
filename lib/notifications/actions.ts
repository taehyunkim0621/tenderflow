"use server";

import { redirect } from "next/navigation";
import { getCurrentSubcontractorId } from "@/lib/current-organisation";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

// Mark as read, then go to the tender. A form (POST) rather than a link, because Next.js
// may load links ahead of time, which would mark things read that nobody opened.
export async function openNotification(formData: FormData) {
  await getCurrentSubcontractorId(); // anyone else is sent away
  const id = formData.get("notificationId");
  if (!isUuid(id)) throw new Error("Invalid notificationId.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("open_notification", { p_notification_id: id });
  if (error) throw new Error(`Could not open the notification: ${error.message}`);
  redirect(`/tenders/${data}`);
}
