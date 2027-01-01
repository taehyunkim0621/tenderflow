import { ActionForm } from "@/components/ActionForm";
import { SiteHeader } from "@/components/SiteHeader";
import { createCompany } from "@/lib/team/actions";
import { fieldClass, primaryClass } from "@/components/styles";

export const metadata = {
  title: "No company | TenderFlow",
};

// For a signed-in person with no company: new through Google, or removed by an admin.
export default function NoCompanyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">You&apos;re not part of a company yet</h1>
        <p className="mt-3 text-muted">
          If you were invited to a company, open your invite link to join it. This also applies
          if an admin removed you and sends a new link.
        </p>

        <div className="mt-8 rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold">Or set up your company</h2>
          <ActionForm action={createCompany} className="mt-3 flex flex-col gap-3">
            <div>
              <label htmlFor="companyName" className="mb-1 block text-sm text-muted">
                Company name
              </label>
              <input
                id="companyName"
                name="companyName"
                type="text"
                required
                maxLength={200}
                autoComplete="organization"
                className={fieldClass}
              />
            </div>
            <button
              type="submit"
              className={primaryClass}
            >
              Create company
            </button>
          </ActionForm>
        </div>
      </main>
    </>
  );
}
