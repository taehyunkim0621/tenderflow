import Link from "next/link";
import { PageShell } from "@/components/PageShell";
import { getCurrentOrganisation } from "@/lib/current-organisation";
import { formatDate, formatDateTime } from "@/lib/format";
import { openNotification } from "@/lib/notifications/actions";
import { headline } from "@/lib/notifications/headline";
import { getNotifications } from "@/lib/notifications/queries";

export const metadata = {
  title: "Notifications | TenderFlow",
};

export default function NotificationsPage() {
  return (
    <PageShell title="Notifications" loading="Loading notifications…">
      <NotificationList />
    </PageShell>
  );
}

async function NotificationList() {
  const organisation = await getCurrentOrganisation(); // signed-out people are sent away
  const notifications = await getNotifications(); // only ever the person's own
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const today = formatDate(new Date(now).toISOString());
  const yesterday = formatDate(new Date(now - 24 * 60 * 60 * 1000).toISOString());

  return (
    <>
      <p className="mt-2 text-muted">
        {organisation.type === "HEAD_CONTRACTOR"
          ? "Questions and award answers from subcontractors."
          : "Invitations, addenda, answers, awards and outcomes for your company."}
      </p>
      {notifications.length === 0 ? (
        <p className="mt-8 rounded-card border border-border bg-surface p-6 text-center text-muted">
          No notifications yet.{" "}
          <Link
            href={organisation.type === "HEAD_CONTRACTOR" ? "/builder" : "/tenders"}
            className="font-medium text-primary underline"
          >
            {organisation.type === "HEAD_CONTRACTOR" ? "Go to your dashboard" : "Browse the noticeboard"}
          </Link>
        </p>
      ) : (
        // Newest first already, so grouping keeps the days in order.
        [...Map.groupBy(notifications, (item) => formatDate(item.createdAt))].map(([day, items]) => (
          <section key={day} className="mt-6">
            <h2 className="text-sm font-semibold text-muted">
              {day === today ? "Today" : day === yesterday ? "Yesterday" : day}
            </h2>
            <ul className="mt-2 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
              {items.map((item) => (
                <li key={item.id}>
                  <form action={openNotification}>
                    <input type="hidden" name="notificationId" value={item.id} />
                    {/* The whole row is the button. Unread: a dot and bold text. */}
                    <button type="submit" className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-muted">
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
          </section>
        ))
      )}
    </>
  );
}
