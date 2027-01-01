import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { BrandPreview } from "@/components/builder/BrandPreview";
import { CompanyDocuments } from "@/components/builder/CompanyDocuments";
import { Field } from "@/components/builder/fields";
import { FormTabs } from "@/components/FormTabs";
import { LogoUploadForm } from "@/components/builder/LogoUploadForm";
import { SiteHeader } from "@/components/SiteHeader";
import {
  deleteKeyPerson,
  deletePastProject,
  saveBrandColour,
  saveCompanyProfile,
  saveKeyPerson,
  savePastProject,
} from "@/lib/builder/actions";
import { deleteLogo } from "@/lib/builder/company-logo-actions";
import { DEFAULT_BRAND_COLOUR } from "@/lib/brand";
import { getCompanyDetails, type KeyPerson, type PastProject } from "@/lib/company";
import { getCompanyDocuments } from "@/lib/company-documents";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { formatCurrency } from "@/lib/format";
import { buttonClass, fieldClass } from "@/components/styles";

export const metadata = {
  title: "Company | TenderFlow",
};

const cardClass = "rounded-card border border-border bg-surface p-6 text-sm";

export default function CompanyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Company</h1>
        <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
          <CompanyContent />
        </Suspense>
      </main>
    </>
  );
}

async function CompanyContent() {
  const company = await getCurrentHeadContractor(); // anyone else is sent away
  const [{ profile, people, projects, branding }, documents] = await Promise.all([
    getCompanyDetails(company.id),
    getCompanyDocuments(company.id),
  ]);

  return (
    <>
      <p className="mt-2 text-muted">
        {company.name}. Details you reuse in bids. Private to your company.
      </p>

      <div className="mt-6">
        <FormTabs
          name="company"
          tabs={[
          { id: "profile", label: "Profile", content: (
            <>
            <section className={cardClass}>
              <h2 className="text-lg font-semibold">Profile</h2>
              <p className="mt-1 text-muted">Every field is optional.</p>
              <ActionForm resetKey={profile.updatedAt} success="Profile saved." action={saveCompanyProfile} className="mt-3 flex flex-col gap-3">
                <input type="hidden" name="updatedAt" value={profile.updatedAt ?? ""} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="ABN" name="abn" inputMode="numeric" defaultValue={profile.abn} />
                  <Field label="ACN" name="acn" inputMode="numeric" defaultValue={profile.acn} />
                  <Field label="Phone" name="phone" type="tel" defaultValue={profile.phone} />
                  <Field label="Email" name="email" type="email" maxLength={320} defaultValue={profile.email} />
                  <Field label="Directors" name="directors" maxLength={500} defaultValue={profile.directors} />
                  <Field label="Authorised signatory" name="signatory" maxLength={200} defaultValue={profile.signatory} />
                </div>
                <Field label="Business address" name="address" maxLength={500} defaultValue={profile.address} />
                <div><button type="submit" className={buttonClass}>Save profile</button></div>
              </ActionForm>
            </section>
            </>
          ) },
          { id: "brand", label: "Logo and colour", content: (
            <>
            <section className={cardClass}>
              <h2 className="text-lg font-semibold">Logo</h2>
              <p className="mt-1 text-muted">Shown on your proposals.</p>
              {branding.logo && (
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  {/* A private file behind a link that expires, so next/image is not used. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={branding.logo.url} alt="Your logo" className="max-h-20 max-w-60 rounded-md border border-border bg-white p-2" />
                  <ActionForm action={deleteLogo}>
                    <button type="submit" className="text-xs underline">Remove logo</button>
                  </ActionForm>
                </div>
              )}
              <LogoUploadForm replaces={Boolean(branding.logo)} />
            </section>
            <section className={cardClass}>
              <h2 className="text-lg font-semibold">Brand colour</h2>
              <p className="mt-1 text-muted">
                Colours the cover, headings and tables of your proposals. It does not change your logo.
              </p>
              <BrandPreview colour={branding.colour ?? DEFAULT_BRAND_COLOUR} />
              <ActionForm resetKey={branding.colour ?? ""} success="Colour saved." action={saveBrandColour} className="mt-3 flex flex-wrap items-end gap-3">
                <label className="block">
                  <span className="mb-1 block text-muted">{branding.colour ? "Your colour" : "Using the default colour"}</span>
                  <input type="color" name="colour" defaultValue={branding.colour ?? DEFAULT_BRAND_COLOUR} className="h-10 w-20 cursor-pointer rounded-md border border-border bg-surface p-1" />
                </label>
                <button type="submit" name="intent" value="save" className={buttonClass}>Save colour</button>
                {branding.colour && (
                  <button type="submit" name="intent" value="default" className="pb-2 text-xs underline">Use the default</button>
                )}
              </ActionForm>
            </section>
            </>
          ) },
          { id: "people", label: `Key people (${people.length})`, content: (
            <>
            <section className={cardClass}>
              <h2 className="text-lg font-semibold">Key people ({people.length})</h2>
              <p className="mt-1 text-muted">Staff whose experience you put forward in a bid.</p>
              <div className="mt-3 flex flex-col gap-2">
                {people.map((person) => (
                  <details key={person.id} className="group rounded-md border border-border">
                    <summary className="flex cursor-pointer list-none items-center gap-3 p-3 hover:bg-surface-muted">
                      <span aria-hidden className="text-muted group-open:rotate-90">▸</span>
                      <span className="font-medium">{person.name}</span>
                      <span className="text-muted">{person.position}</span>
                    </summary>
                    <div className="border-t border-border p-3">
                      <ActionForm resetKey={person.updatedAt} success="Saved." action={saveKeyPerson} className="flex flex-col gap-3">
                        <input type="hidden" name="personId" value={person.id} />
                        <input type="hidden" name="updatedAt" value={person.updatedAt} />
                        <PersonFields person={person} />
                        <div><button type="submit" className={buttonClass}>Save person</button></div>
                      </ActionForm>
                      <ActionForm action={deleteKeyPerson} className="mt-2">
                        <input type="hidden" name="personId" value={person.id} />
                        <button type="submit" className="text-xs underline">Remove {person.name}</button>
                      </ActionForm>
                    </div>
                  </details>
                ))}
              </div>
              <details className="mt-3">
                <summary className={`inline-block cursor-pointer list-none ${buttonClass}`}>+ Add person</summary>
                {/* resetKey: empty fields again once someone has been added. */}
                <ActionForm resetKey={people.length} success="Person added." action={saveKeyPerson} className="mt-3 flex flex-col gap-3">
                  <PersonFields />
                  <div><button type="submit" className={buttonClass}>Add person</button></div>
                </ActionForm>
              </details>
            </section>
            </>
          ) },
          { id: "projects", label: `Past projects (${projects.length})`, content: (
            <>
            <section className={cardClass}>
              <h2 className="text-lg font-semibold">Past projects ({projects.length})</h2>
              <p className="mt-1 text-muted">Finished jobs you can show a client.</p>
              <div className="mt-3 flex flex-col gap-2">
                {projects.map((project) => (
                  <details key={project.id} className="group rounded-md border border-border">
                    <summary className="flex cursor-pointer list-none items-center gap-3 p-3 hover:bg-surface-muted">
                      <span aria-hidden className="text-muted group-open:rotate-90">▸</span>
                      <span className="min-w-0">
                        <span className="block font-medium">{project.name}</span>
                        <span className="block text-muted">
                          {[project.location, project.yearCompleted, project.value !== undefined && formatCurrency(project.value)]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </summary>
                    <div className="border-t border-border p-3">
                      <ActionForm resetKey={project.updatedAt} success="Saved." action={savePastProject} className="flex flex-col gap-3">
                        <input type="hidden" name="projectId" value={project.id} />
                        <input type="hidden" name="updatedAt" value={project.updatedAt} />
                        <ProjectFields project={project} />
                        <div><button type="submit" className={buttonClass}>Save project</button></div>
                      </ActionForm>
                      <ActionForm action={deletePastProject} className="mt-2">
                        <input type="hidden" name="projectId" value={project.id} />
                        <button type="submit" className="text-xs underline">Remove {project.name}</button>
                      </ActionForm>
                    </div>
                  </details>
                ))}
              </div>
              <details className="mt-3">
                <summary className={`inline-block cursor-pointer list-none ${buttonClass}`}>+ Add past project</summary>
                {/* resetKey: empty fields again once one has been added. */}
                <ActionForm resetKey={projects.length} success="Project added." action={savePastProject} className="mt-3 flex flex-col gap-3">
                  <ProjectFields />
                  <div><button type="submit" className={buttonClass}>Add project</button></div>
                </ActionForm>
              </details>
            </section>
            </>
          ) },
          { id: "documents", label: "Documents", content: (
            <>
            <section className={cardClass}>
              <h2 className="text-lg font-semibold">Documents</h2>
              <p className="mt-1 text-muted">Insurances, licences and plans. None is compulsory.</p>
              <CompanyDocuments documents={documents} now={new Date()} />
            </section>
            </>
          ) },
          ]}
        />
      </div>
    </>
  );
}

function PersonFields({ person }: { person?: KeyPerson }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" name="name" required maxLength={200} defaultValue={person?.name} />
        <Field label="Position" name="position" required maxLength={100} defaultValue={person?.position} />
      </div>
      <Text label="Qualifications (optional)" name="qualifications" max={1000} value={person?.qualifications} />
      <Text label="Experience (optional)" name="experience" max={3000} value={person?.experience} />
    </>
  );
}

function ProjectFields({ project }: { project?: PastProject }) {
  return (
    <>
      <Field label="Project name" name="name" required maxLength={200} defaultValue={project?.name} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Client (optional)" name="client" maxLength={200} defaultValue={project?.client} />
        <Field label="Location (optional)" name="location" maxLength={200} defaultValue={project?.location} />
        <Field label="Value, $ (optional)" name="value" inputMode="numeric" defaultValue={project?.value} />
        <Field label="Year completed (optional)" name="yearCompleted" inputMode="numeric" maxLength={4} defaultValue={project?.yearCompleted} />
      </div>
      <Text label="Description (optional)" name="description" max={2000} value={project?.description} />
    </>
  );
}

function Text({ label, name, max, value }: { label: string; name: string; max: number; value?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-muted">{label}</span>
      <textarea name={name} rows={2} maxLength={max} defaultValue={value} className={fieldClass} />
    </label>
  );
}
