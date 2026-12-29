import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { buttonClass } from "@/components/builder/fields";
import { trackingStyles } from "@/components/PackageActivityBadge";
import { cancelInvitation } from "@/lib/builder/actions";
import type { SentInvitation } from "@/lib/directory/invitations";
import type { PackageResponse } from "@/lib/directory/responses";
import { formatDate, notQuotingReasonLabels } from "@/lib/format";
import { PACKAGE_TRACKING_STATUSES } from "@/types/package-tracking";

// One package's companies on the head contractor's tender page: how many are at each stage
// (the "coverage"), then who they are. Both lists are already limited to this package.
export function PackageCompanies({ tenderId, packageId, responses, invitations, canInvite, canCancel, cancelled }: {
  tenderId: string;
  packageId: string;
  responses: PackageResponse[];
  invitations: SentInvitation[]; // includes cancelled ones
  canInvite: boolean; // tender open and the package still taking quotes
  canCancel: boolean; // tender open
  cancelled: boolean; // the whole tender was cancelled
}) {
  const waiting = responses.filter((response) => !response.status).length;
  const counts = [
    ...(waiting ? [`${waiting} invited, no response`] : []),
    ...PACKAGE_TRACKING_STATUSES.map((status) => {
      const count = responses.filter((response) => response.status === status).length;
      return count ? `${count} ${trackingStyles[status].label.toLowerCase()}` : "";
    }).filter(Boolean),
  ];
  const covered = responses.some((r) => r.status === "QUOTING" || r.status === "QUOTED");

  // Companies whose invitation was cancelled and who never responded are listed too, so
  // the record of asking them stays visible.
  const dropped = invitations.filter(
    (invitation) =>
      invitation.cancelledAt &&
      !responses.some((r) => r.organisationId === invitation.organisationId),
  );

  return (
    <div className="mt-3 flex flex-col items-start gap-2 text-sm">
      <p className="text-muted">{counts.length ? counts.join(" · ") : "No responses yet."}</p>
      {!covered && !cancelled && (
        <p className="font-medium text-status-closing-fg">Nobody is quoting or has quoted yet.</p>
      )}

      {(responses.length > 0 || dropped.length > 0) && (
        <details className="w-full">
          <summary className="cursor-pointer text-muted hover:text-foreground">
            Companies ({responses.length})
          </summary>
          <ul className="mt-2 divide-y divide-border">
            {responses.map((response) => {
              const invitation = invitations.find(
                (i) => i.organisationId === response.organisationId,
              );
              return (
                <li key={response.organisationId} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="grow">
                    <Link href={`/builder/subcontractors/${response.organisationId}`} className="font-medium hover:underline">
                      {response.companyName}
                    </Link>
                    <span className="block text-muted">
                      {invitation
                        ? `Invited ${formatDate(invitation.invitedAt)}${invitation.invitedBy ? ` by ${invitation.invitedBy}` : ""}`
                        : "Found on noticeboard"}
                      {invitation?.cancelledAt && ` · Cancelled ${formatDate(invitation.cancelledAt)}`}
                      {response.statusChangedAt && ` · Updated ${formatDate(response.statusChangedAt)}`}
                      {response.status === "NOT_QUOTING" && response.notQuotingReason &&
                        ` · ${notQuotingReasonLabels[response.notQuotingReason]}`}
                    </span>
                    {(response.email || response.phone) && (
                      <span className="flex flex-wrap gap-x-4">
                        {response.email && <a href={`mailto:${response.email}`} className="text-primary underline">{response.email}</a>}
                        {response.phone && <span>{response.phone}</span>}
                      </span>
                    )}
                  </span>
                  {response.status ? (
                    <Badge className={trackingStyles[response.status].className}>
                      {trackingStyles[response.status].label}
                    </Badge>
                  ) : (
                    <Badge className="bg-status-invited-bg text-status-invited-fg">Invited</Badge>
                  )}
                  {canCancel && response.invited && (
                    // <details> gives a two-step confirm without any JavaScript of our own.
                    <details>
                      <summary className="cursor-pointer text-muted hover:text-foreground">Cancel invitation</summary>
                      <ActionForm action={cancelInvitation} className="mt-2">
                        <input type="hidden" name="tenderId" value={tenderId} />
                        <input type="hidden" name="packageId" value={packageId} />
                        <input type="hidden" name="organisationId" value={response.organisationId} />
                        <button type="submit" className={buttonClass}>Confirm cancel invitation</button>
                      </ActionForm>
                    </details>
                  )}
                </li>
              );
            })}
            {dropped.map((invitation) => (
              <li key={invitation.organisationId} className="py-2">
                <span className="font-medium">{invitation.companyName}</span>
                <span className="block text-muted">
                  Invited {formatDate(invitation.invitedAt)}
                  {invitation.invitedBy && ` by ${invitation.invitedBy}`}
                  {` · Cancelled ${formatDate(invitation.cancelledAt!)}`}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {canInvite && (
        <Link href={`/builder/tenders/${tenderId}/packages/${packageId}/invite`} className={buttonClass}>
          Invite subcontractors
        </Link>
      )}
    </div>
  );
}
