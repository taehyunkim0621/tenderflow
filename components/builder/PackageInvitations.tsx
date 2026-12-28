import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { buttonClass } from "@/components/builder/fields";
import { cancelInvitation } from "@/lib/builder/actions";
import type { SentInvitation } from "@/lib/directory/invitations";
import { formatDate } from "@/lib/format";

// One package's invitations on the head contractor's tender page.
export function PackageInvitations({ tenderId, packageId, invitations, canInvite, canCancel }: {
  tenderId: string;
  packageId: string;
  invitations: SentInvitation[]; // this package's, including cancelled ones
  canInvite: boolean; // tender open and the package still taking quotes
  canCancel: boolean; // tender open
}) {
  const standing = invitations.filter((invitation) => !invitation.cancelledAt).length;

  return (
    <div className="mt-3 flex flex-col items-start gap-2 text-sm">
      {invitations.length === 0 ? (
        <p className="text-muted">No invitations sent.</p>
      ) : (
        <details className="w-full">
          <summary className="cursor-pointer text-muted hover:text-foreground">{standing} invited</summary>
          <ul className="mt-2 divide-y divide-border">
            {invitations.map((invitation) => (
              <li key={invitation.organisationId} className="flex flex-wrap items-center gap-3 py-2">
                <span className="grow">
                  <span className="font-medium">{invitation.companyName}</span>
                  <span className="block text-muted">
                    Invited {formatDate(invitation.invitedAt)}
                    {invitation.invitedBy && ` by ${invitation.invitedBy}`}
                    {invitation.cancelledAt && ` · Cancelled ${formatDate(invitation.cancelledAt)}`}
                  </span>
                </span>
                {canCancel && !invitation.cancelledAt && (
                  // <details> gives a two-step confirm without any JavaScript of our own.
                  <details>
                    <summary className="cursor-pointer text-muted hover:text-foreground">Cancel invitation</summary>
                    <ActionForm action={cancelInvitation} className="mt-2">
                      <input type="hidden" name="tenderId" value={tenderId} />
                      <input type="hidden" name="packageId" value={packageId} />
                      <input type="hidden" name="organisationId" value={invitation.organisationId} />
                      <button type="submit" className={buttonClass}>Confirm cancel invitation</button>
                    </ActionForm>
                  </details>
                )}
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
