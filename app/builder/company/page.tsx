import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { CompanyDocuments } from "@/components/builder/CompanyDocuments";
import { buttonClass, Field, fieldClass, primaryClass } from "@/components/builder/fields";
import { SiteHeader } from "@/components/SiteHeader";
import { deleteKeyPerson, saveCompanyProfile, saveKeyPerson } from "@/lib/builder/actions";
import { getCompanyDetails, type KeyPerson } from "@/lib/company";
import { getCompanyDocuments } from "@/lib/company-documents";
import { getCurrentHeadContractor } from "@/lib/current-organisation";

export const metadata = {
  title: "Company | TenderFlow",
};

const cardClass = "mt-6 rounded-card border border-border bg-surface p-6 text-sm";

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
  const [{ profile, people }, documents] = await Promise.all([
    getCompanyDetails(company.id),
    getCompanyDocuments(company.id),
  ]);

  return (
    <>
      <p className="mt-2 text-muted">
        {company.name}. Details you reuse in bids. Private to your company.
      </p>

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
          <div><button type="submit" className={primaryClass}>Save profile</button></div>
        </ActionForm>
      </section>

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

      <section className={cardClass}>
        <h2 className="text-lg font-semibold">Documents</h2>
        <p className="mt-1 text-muted">Insurances, licences and plans. None is compulsory.</p>
        <CompanyDocuments documents={documents} now={new Date()} />
      </section>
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

function Text({ label, name, max, value }: { label: string; name: string; max: number; value?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-muted">{label}</span>
      <textarea name={name} rows={2} maxLength={max} defaultValue={value} className={fieldClass} />
    </label>
  );
}
