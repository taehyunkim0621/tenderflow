import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import {
  buttonClass,
  PackageFields,
  primaryClass,
  ProjectFields,
  TenderTimeFields,
} from "@/components/builder/fields";
import { SiteHeader } from "@/components/SiteHeader";
import { TenderStatusBadge } from "@/components/TenderStatusBadge";
import {
  deletePackage,
  deleteTender,
  savePackage,
  updateProject,
  updateTender,
} from "@/lib/builder/actions";
import { getOwnTender } from "@/lib/builder/queries";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import {
  categoryLabels,
  formatDateTime,
  formatValueRange,
  toMelbourneInput,
  tradeLabels,
} from "@/lib/format";
import { shownTenderStatus } from "@/lib/tenders";

export const metadata = {
  title: "Tender | TenderFlow",
};

const cardClass = "mt-6 rounded-card border border-border bg-surface p-6";
const summaryClass = "cursor-pointer text-sm text-muted hover:text-foreground";

export default function BuilderTenderPage({ params }: PageProps<"/builder/tenders/[tenderId]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <Link href="/builder" className="text-sm text-muted hover:text-foreground">← Back to dashboard</Link>
        <Suspense fallback={<p className="mt-8 text-muted">Loading tender…</p>}>
          <TenderContent params={params} />
        </Suspense>
      </main>
    </>
  );
}

async function TenderContent({ params }: { params: PageProps<"/builder/tenders/[tenderId]">["params"] }) {
  const { tenderId } = await params;
  const company = await getCurrentHeadContractor();
  const own = await getOwnTender(company.id, tenderId);
  if (!own) notFound(); // unknown, or another builder's

  const { tender, estimatedBudget, canEditProject, createdBy, versions } = own;
  const { project, tradePackages } = tender;
  const isDraft = tender.status === "DRAFT";
  // Reading the clock is fine here: this renders per request.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  return (
    <>
      <div className="mt-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{project.name}</h1>
          <p className="mt-1 text-muted">
            {project.suburb}, {project.state} · {categoryLabels[project.category]} ·{" "}
            {formatValueRange(project.estimatedValueMin, project.estimatedValueMax)}
          </p>
        </div>
        <TenderStatusBadge status={shownTenderStatus(tender, now)} />
      </div>
      {project.description && <p className="mt-3 text-muted">{project.description}</p>}
      {createdBy && <p className="mt-2 text-sm text-muted">Created by {createdBy}</p>}

      {canEditProject && (
        <details className="mt-3">
          <summary className={summaryClass}>Edit project details</summary>
          <div className={cardClass}>
            {/* key: new fields when the record changes, so they match "updatedAt". */}
            <ActionForm key={versions.project} action={updateProject} className="flex flex-col gap-3">
              <input type="hidden" name="updatedAt" value={versions.project} />
              <input type="hidden" name="projectId" value={project.id} />
              <ProjectFields project={project} />
              <div><button type="submit" className={buttonClass}>Save project</button></div>
            </ActionForm>
          </div>
        </details>
      )}

      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Dates and budget</h2>
        {isDraft ? (
          <ActionForm key={versions.tender} action={updateTender} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="updatedAt" value={versions.tender} />
            <input type="hidden" name="tenderId" value={tender.id} />
            <TenderTimeFields
              opens={toMelbourneInput(tender.opensAt)}
              closes={toMelbourneInput(tender.closesAt)}
              budget={estimatedBudget}
            />
            <div><button type="submit" className={buttonClass}>Save changes</button></div>
          </ActionForm>
        ) : (
          <p className="mt-3 text-sm">
            Opened {formatDateTime(tender.opensAt)}. Closes {formatDateTime(tender.closesAt)}.
            {estimatedBudget !== undefined && ` Your budget: $${estimatedBudget.toLocaleString("en-AU")}.`}
          </p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Trade packages ({tradePackages.length})</h2>
        <ul className="mt-3 flex flex-col gap-3">
          {tradePackages.map((pkg) => (
            <li key={pkg.id} className="rounded-card border border-border bg-surface p-5">
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-semibold">{pkg.name}</h3>
                <span className="rounded-md bg-surface-muted px-2.5 py-1 text-xs font-medium">
                  {tradeLabels[pkg.trade]}
                </span>
              </div>
              {pkg.description && <p className="mt-2 text-sm text-muted">{pkg.description}</p>}
              <p className="mt-2 text-sm">
                <span className="text-muted">Quotes due: </span>
                <span className="font-medium">{formatDateTime(pkg.quoteDueAt)}</span>
              </p>
              {isDraft && (
                <div className="mt-3 flex flex-col gap-2">
                  <details>
                    <summary className={summaryClass}>Edit package</summary>
                    <ActionForm key={versions.packages.get(pkg.id)} action={savePackage} className="mt-3 flex flex-col gap-3">
                      <input type="hidden" name="updatedAt" value={versions.packages.get(pkg.id)} />
                      <input type="hidden" name="tenderId" value={tender.id} />
                      <input type="hidden" name="packageId" value={pkg.id} />
                      <PackageFields pkg={{ ...pkg, quoteDue: toMelbourneInput(pkg.quoteDueAt) }} />
                      <div><button type="submit" className={buttonClass}>Save package</button></div>
                    </ActionForm>
                  </details>
                  <details>
                    <summary className={summaryClass}>Remove package</summary>
                    <ActionForm action={deletePackage} className="mt-2">
                      <input type="hidden" name="tenderId" value={tender.id} />
                      <input type="hidden" name="packageId" value={pkg.id} />
                      <button type="submit" className={buttonClass}>Confirm remove</button>
                    </ActionForm>
                  </details>
                </div>
              )}
            </li>
          ))}
        </ul>

        {isDraft && (
          <div className={cardClass}>
            <h3 className="font-semibold">Add a package</h3>
            {/* key: a new, empty form after a package has been added. */}
            <ActionForm key={tradePackages.length} action={savePackage} className="mt-3 flex flex-col gap-3">
              <input type="hidden" name="tenderId" value={tender.id} />
              <PackageFields />
              <div><button type="submit" className={primaryClass}>Add package</button></div>
            </ActionForm>
          </div>
        )}
      </section>

      {/* Hidden from members; the database refuses them whatever the page shows. */}
      {isDraft && company.role === "ADMIN" && (
        <details className="mt-8">
          <summary className={summaryClass}>Delete this draft tender</summary>
          <p className="mt-2 text-sm text-muted">This removes its packages too. It cannot be undone.</p>
          <ActionForm action={deleteTender} className="mt-2">
            <input type="hidden" name="tenderId" value={tender.id} />
            <button type="submit" className={buttonClass}>Confirm delete</button>
          </ActionForm>
        </details>
      )}
    </>
  );
}
