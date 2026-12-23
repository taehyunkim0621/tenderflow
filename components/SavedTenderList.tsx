import Link from "next/link";
import { SaveTenderButton } from "@/components/SaveTenderButton";
import { TenderCard } from "@/components/TenderCard";
import { getCurrentSubcontractorId } from "@/lib/current-subcontractor";
import { getSavedTenders } from "@/lib/my-tenders";
import { getSubcontractorActivity } from "@/lib/subcontractor-activity";

// The watchlist: whole tenders the organisation saved. A server component, so it can
// load its own data.
export async function SavedTenderList() {
  const activity = await getSubcontractorActivity(await getCurrentSubcontractorId());
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const tenders = await getSavedTenders(activity.savedTenderIds, now);

  if (tenders.length === 0) {
    return (
      <p className="mt-8 rounded-card border border-border bg-surface p-6 text-center text-muted">
        You haven&apos;t saved any tenders yet.{" "}
        <Link href="/tenders" className="font-medium text-primary underline">
          Browse the noticeboard
        </Link>
        .
      </p>
    );
  }

  return (
    <ul className="mt-8 flex flex-col gap-6">
      {tenders.map((tender) => (
        <li key={tender.id} className="flex flex-col items-start gap-2">
          <div className="w-full">
            <TenderCard tender={tender} now={now} activity={activity} />
          </div>
          <SaveTenderButton tenderId={tender.id} saved />
        </li>
      ))}
    </ul>
  );
}
