import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Field } from "@/components/builder/fields";
import { SiteHeader } from "@/components/SiteHeader";
import { saveProfile } from "@/lib/company/actions";
import { getProfile } from "@/lib/company/queries";
import { getCurrentOrganisation, homePathFor } from "@/lib/current-organisation";
import { formatDateTime, tradeLabels } from "@/lib/format";
import { AUSTRALIAN_STATES } from "@/types/project";
import { TRADES } from "@/types/trade-package";
import { fieldClass, primaryClass } from "@/components/styles";

export const metadata = {
  title: "Company | TenderFlow",
};

export default function CompanyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Company</h1>
        <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
          <CompanyContent />
        </Suspense>
      </main>
    </>
  );
}

async function CompanyContent() {
  const company = await getCurrentOrganisation();
  if (company.type !== "SUBCONTRACTOR") redirect(homePathFor(company.type));
  const profile = await getProfile(company.id);
  const isAdmin = company.role === "ADMIN";

  return (
    <>
      <p className="mt-2 text-muted">
        {company.name}. Head contractors will be able to find listed companies by trade and state.
      </p>
      <p className="mt-2 text-sm font-medium">
        {profile?.listed ? "Your company is listed in the directory." : "Your company is not listed."}
        {profile && <span className="font-normal text-muted"> Last saved {formatDateTime(profile.updatedAt)}.</span>}
      </p>
      {!isAdmin && <p className="mt-2 text-sm text-muted">Only an admin in your company can change this.</p>}

      <div className="mt-6 rounded-card border border-border bg-surface p-6">
        {/* key: fresh fields after a save, matching the hidden version. */}
        <ActionForm resetKey={profile?.updatedAt ?? "new"} success="Profile saved." action={saveProfile} className="flex flex-col gap-5">
          <input type="hidden" name="updatedAt" value={profile?.updatedAt ?? ""} />
          {/* A disabled fieldset makes everything inside it read-only for members. */}
          <fieldset disabled={!isAdmin} className="flex flex-col gap-5">
            <Checks legend="Trades" name="trade" selected={profile?.trades} options={TRADES.map((t) => [t, tradeLabels[t]])} />
            <Checks legend="States you work in" name="state" selected={profile?.states} options={AUSTRALIAN_STATES.map((s) => [s, s])} />
            <label className="block">
              <span className="mb-1 block text-sm text-muted">Short description (optional)</span>
              <textarea name="description" rows={3} maxLength={500} defaultValue={profile?.description} className={fieldClass} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Business email (optional)" name="email" type="email" maxLength={320} defaultValue={profile?.email} />
              <Field label="Business phone (optional)" name="phone" type="tel" maxLength={30} defaultValue={profile?.phone} />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="listed" defaultChecked={profile?.listed} className="mt-1" />
              <span>
                <span className="font-medium">List us in the directory</span>
                <span className="block text-muted">
                  Head contractors will see your company name and everything on this page.
                </span>
              </span>
            </label>
            {isAdmin && <div><button type="submit" className={primaryClass}>Save profile</button></div>}
          </fieldset>
        </ActionForm>
      </div>
    </>
  );
}

function Checks({ legend, name, options, selected = [] }: {
  legend: string;
  name: string;
  options: [value: string, label: string][];
  selected?: string[];
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {options.map(([value, label]) => (
          <label key={value} className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name={name} value={value} defaultChecked={selected.includes(value)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
