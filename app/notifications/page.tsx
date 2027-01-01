import { Suspense } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { getCurrentOrganisation } from "@/lib/current-organisation";
import { formatDateTime } from "@/lib/format";
import { openNotification } from "@/lib/notifications/actions";
import { getNotifications, type Notification } from "@/lib/notifications/queries";

export const metadata = {
  title: "Notifications | TenderFlow",
};

// The sentence for each kind. A "switch" picks the line that matches the value.
function headline(item: Notification) {
  const { headContractorName: builder, projectName: project, packageName } = item;
  switch (item.kind) {
    case "ADDENDUM":
      return `${builder} issued Addendum ${item.addendumNumber} on ${project}`;
    case "AWARDED":
      return `${builder} awarded you ${packageName} on ${project}`;
    case "PLEASE_ACCEPT":
      return `${builder} offered you ${packageName} on ${project}. Accept or decline`;
    case "NOT_SELECTED":
      return `You were not selected for ${packageName} on ${project}`;
    case "AWARD_WITHDRAWN":
      return `${builder} withdrew your award of ${packageName} on ${project}`;
    case "TENDER_LOST":
      return `${builder}'s tender for ${project} was unsuccessful`;
    case "AWARD_ACCEPTED":
      return `${item.companyName} accepted ${packageName} on ${project}`;
    case "AWARD_DECLINED":
      return `${item.companyName} declined ${packageName} on ${project}`;
  }
}

export default function NotificationsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Notifications</h1>
        <Suspense fallback={<p className="mt-8 text-muted">Loading notifications…</p>}>
          <NotificationList />
        </Suspense>
      </main>
    </>
  );
}

async function NotificationList() {
  const organisation = await getCurrentOrganisation(); // signed-out people are sent away
  const notifications = await getNotifications(); // only ever the person's own

  return (
    <>
      <p className="mt-2 text-muted">
        {organisation.type === "HEAD_CONTRACTOR"
          ? "Answers from subcontractors to your awards."
          : "Addenda, awards and outcomes for the packages your company follows."}
      </p>
      {notifications.length === 0 ? (
        <p className="mt-8 rounded-card border border-border bg-surface p-6 text-center text-muted">
          No notifications yet.
        </p>
      ) : (
        <ul className="mt-8 flex flex-col gap-2">
          {notifications.map((item) => (
            <li key={item.id}>
              <form action={openNotification}>
                <input type="hidden" name="notificationId" value={item.id} />
                {/* The whole row is the button. Unread: a dot, a stronger border, bold text. */}
                <button
                  type="submit"
                  className={`flex w-full items-start gap-3 rounded-card border bg-surface p-4 text-left hover:bg-surface-muted ${
                    item.isRead ? "border-border" : "border-primary"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${item.isRead ? "" : "bg-primary"}`}
                  />
                  <span>
                    <span className={`block ${item.isRead ? "" : "font-semibold"}`}>
                      {!item.isRead && <span className="sr-only">Unread: </span>}
                      {headline(item)}
                    </span>
                    <span className="block text-sm text-muted">
                      {item.addendumTitle && `${item.addendumTitle} · `}
                      {formatDateTime(item.createdAt)}
                    </span>
                  </span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
