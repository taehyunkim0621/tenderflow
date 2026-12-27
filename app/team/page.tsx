import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { InviteForm } from "@/components/InviteForm";
import { SiteHeader } from "@/components/SiteHeader";
import { getCurrentOrganisation } from "@/lib/current-organisation";
import { formatDate } from "@/lib/format";
import { removeMember, revokeInvitation } from "@/lib/team/actions";
import { getPendingInvitations, getTeamMembers } from "@/lib/team/queries";

export const metadata = {
  title: "Team | TenderFlow",
};

const buttonClass =
  "rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted";
const cardClass = "mt-6 rounded-card border border-border bg-surface p-6";

export default function TeamPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Team</h1>
        <Suspense fallback={<p className="mt-8 text-muted">Loading your team…</p>}>
          <TeamContent />
        </Suspense>
      </main>
    </>
  );
}

async function TeamContent() {
  const company = await getCurrentOrganisation(); // signed in, and still part of a company
  const members = await getTeamMembers();
  // Decides what to SHOW. The database refuses a non-admin whatever the page shows.
  const isAdmin = members.some((member) => member.isYou && member.role === "ADMIN");
  const invitations = isAdmin ? await getPendingInvitations() : [];

  return (
    <>
      <p className="mt-2 text-muted">
        {company.type === "HEAD_CONTRACTOR"
          ? "Everyone here works on your company's tenders."
          : "Everyone here shares saved tenders, tracking and quotes."}
      </p>

      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Members ({members.length})</h2>
        <ul className="mt-3 divide-y divide-border">
          {members.map((member) => (
            <li key={member.userId} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="grow">
                {member.email}
                {member.isYou && <span className="text-muted"> (you)</span>}
              </span>
              <Badge className="bg-surface-muted text-muted">
                {member.role === "ADMIN" ? "Admin" : "Member"}
              </Badge>
              {isAdmin && member.role === "MEMBER" && (
                // <details> gives a two-step confirm without any JavaScript of our own.
                <details>
                  <summary className="cursor-pointer text-muted hover:text-foreground">
                    Remove
                  </summary>
                  <ActionForm action={removeMember} className="mt-2">
                    <input type="hidden" name="userId" value={member.userId} />
                    <button type="submit" className={buttonClass}>
                      Confirm remove
                    </button>
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isAdmin && (
        <section className={cardClass}>
          <h2 className="text-lg font-semibold">Invite a colleague</h2>
          <div className="mt-3">
            <InviteForm />
          </div>

          {invitations.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-semibold">Waiting to join</h3>
              <ul className="mt-2 divide-y divide-border">
                {invitations.map((invitation) => (
                  <li key={invitation.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                    <span className="grow">{invitation.email}</span>
                    <span className="text-muted">Expires {formatDate(invitation.expiresAt)}</span>
                    <ActionForm action={revokeInvitation}>
                      <input type="hidden" name="invitationId" value={invitation.id} />
                      <button type="submit" className={buttonClass}>
                        Cancel invite
                      </button>
                    </ActionForm>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}
