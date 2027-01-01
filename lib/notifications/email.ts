import "server-only"; // the build fails if browser code ever imports this

import { openMailer } from "@/lib/email";
import { headline } from "@/lib/notifications/headline";
import type { NotificationKind } from "@/lib/notifications/queries";
import { createAdminClient } from "@/lib/supabase/admin";

type WaitingEmail = {
  email: string;
  kind: NotificationKind;
  project_name: string;
  head_contractor_name: string;
  package_name: string | null;
  addendum_number: number | null;
  company_name: string | null;
};

// Emails every notification that has not been emailed yet. Call it with after(), once the
// action has saved. It never throws: a mail problem must not look like a failed action.
export async function sendNotificationEmails() {
  try {
    const appUrl = process.env.APP_URL;
    // Checked BEFORE claiming, so a missing setting leaves the emails waiting.
    if (!appUrl || !process.env.SMTP_HOST) {
      console.warn("Notification emails not sent: APP_URL or SMTP_HOST is not set.");
      return;
    }

    const skip = (process.env.EMAIL_SKIP ?? "")
      .split(",")
      .map((address) => address.trim().toLowerCase());

    // The secret key, because only the server may read other people's email addresses.
    const { data, error } = await createAdminClient().rpc("claim_notification_emails");
    if (error) throw new Error(error.message);

    const waiting = data as WaitingEmail[];
    if (waiting.length === 0) return;

    // One connection for the whole batch. One at a time, which is gentle on Gmail.
    const mailer = openMailer();
    for (const row of waiting) {
      if (skip.includes(row.email.toLowerCase())) continue;
      const sentence = headline({
        kind: row.kind,
        projectName: row.project_name,
        headContractorName: row.head_contractor_name,
        packageName: row.package_name ?? undefined,
        addendumNumber: row.addendum_number ?? undefined,
        companyName: row.company_name ?? undefined,
      });
      // A try inside the loop: one bad address does not stop the others.
      try {
        await mailer.send({
          to: row.email,
          subject: sentence,
          text: `${sentence}\n\nSee it in TenderFlow: ${new URL("/notifications", appUrl)}\n`,
        });
      } catch (error) {
        console.error("A notification email could not be sent:", error);
      }
    }
    mailer.close();
  } catch (error) {
    console.error("Notification emails could not be sent:", error);
  }
}
