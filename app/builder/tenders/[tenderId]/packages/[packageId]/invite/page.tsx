import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Badge } from "@/components/Badge";
import { CompanySummary } from "@/components/directory/CompanySummary";
import { DirectoryFilterForm } from "@/components/directory/DirectoryFilterForm";
import { DirectoryPages } from "@/components/directory/DirectoryPages";
import { SiteHeader } from "@/components/SiteHeader";
import { inviteToPackage } from "@/lib/builder/actions";
import { getOwnTender } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { getSentInvitations } from "@/lib/directory/invitations";
import { parseDirectoryFilters, searchSubcontractors } from "@/lib/directory/queries";
import { formatDate, formatDateTime, tradeLabels } from "@/lib/format";
import { primaryClass } from "@/components/styles";

export const metadata = {
  title: "Invite subcontractors | TenderFlow",
};

type Props = PageProps<"/builder/tenders/[tenderId]/packages/[packageId]/invite">;

export default function InvitePage({ params, searchParams }: Props) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <InviteContent params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}

async function InviteContent({ params, searchParams }: Props) {
  const { tenderId, packageId } = await params;
  const company = await getCurrentHeadContractor();
  const own = await getOwnTender(company.id, tenderId);
  const pkg = own?.tender.tradePackages.find((p) => p.id === packageId);
  if (!own || !pkg) notFound(); // unknown, or another builder's
  const { tender } = own;

  // With nothing chosen in the URL, start with the package's trade and the project's state.
  const query = await searchParams;
  const filters = parseDirectoryFilters({
    ...query,
    trade: query.trade ?? pkg.trade,
    state: query.state ?? tender.project.state,
  });
  const [{ companies, total }, invitations] = await Promise.all([
    searchSubcontractors(filters),
    getSentInvitations(tender.id),
  ]);
  const invited = new Map(
    invitations.filter((i) => i.packageId === pkg.id && !i.cancelledAt).map((i) => [i.organisationId, i.invitedAt]),
  );

  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const canInvite =
    tender.status === "OPEN" && Date.parse(tender.closesAt) > now && Date.parse(pkg.quoteDueAt) > now;
  const path = `/builder/tenders/${tender.id}/packages/${pkg.id}/invite`;

  return (
    <>
      <Link href={`/builder/tenders/${tender.id}?tab=packages`} className="text-sm text-muted hover:text-foreground">
        ← Back to {tender.project.name}
      </Link>
      <h1 className="mt-4 text-3xl font-bold">Invite subcontractors</h1>
      <p className="mt-1 text-muted">
        {pkg.name} · {tradeLabels[pkg.trade]} · quotes due {formatDateTime(pkg.quoteDueAt)}
      </p>
      <p className="mt-1 text-sm text-muted">{invited.size} invited so far.</p>
      {!canInvite && (
        <p className="mt-4 text-sm font-medium text-status-closing-fg">
          This package cannot take invitations: the tender must be published and open, and the
          quote due time in the future.
        </p>
      )}

      <DirectoryFilterForm action={path} filters={filters} />
      <p className="mt-6 text-sm text-muted">{total} {total === 1 ? "company" : "companies"}</p>

      {companies.length === 0 ? (
        <p className="mt-3 rounded-card border border-border bg-surface p-6 text-center text-muted">
          No listed companies match.
        </p>
      ) : (
        <ActionForm action={inviteToPackage} className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="tenderId" value={tender.id} />
          <input type="hidden" name="packageId" value={pkg.id} />
          {companies.map((listed) => {
            const invitedAt = invited.get(listed.organisationId);
            return (
              <label key={listed.organisationId} className="flex items-start gap-3 rounded-card border border-border bg-surface p-5">
                {invitedAt ? (
                  <Badge className="bg-status-invited-bg text-status-invited-fg">
                    Invited {formatDate(invitedAt)}
                  </Badge>
                ) : (
                  canInvite && (
                    <input type="checkbox" name="organisationId" value={listed.organisationId} className="mt-1" />
                  )
                )}
                <CompanySummary company={listed} />
              </label>
            );
          })}
          {canInvite && <div><button type="submit" className={primaryClass}>Invite ticked companies</button></div>}
        </ActionForm>
      )}
      <DirectoryPages path={path} filters={filters} total={total} />
    </>
  );
}
