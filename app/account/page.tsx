import { Suspense } from "react";
import { ActionForm } from "@/components/ActionForm";
import { Field, primaryClass } from "@/components/builder/fields";
import { SiteHeader } from "@/components/SiteHeader";
import { changePassword } from "@/lib/account/actions";
import { getCurrentOrganisation } from "@/lib/current-organisation";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Account | TenderFlow",
};

export default function AccountPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">Account</h1>
        <Suspense fallback={<p className="mt-8 text-muted">Loading…</p>}>
          <AccountContent />
        </Suspense>
      </main>
    </>
  );
}

async function AccountContent() {
  await getCurrentOrganisation(); // signed-out visitors are sent away
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  return (
    <>
      <p className="mt-2 text-muted">Signed in as {data?.claims.email}</p>
      <section className="mt-6 rounded-card border border-border bg-surface p-6">
        <h2 className="mb-3 text-lg font-semibold">Change password</h2>
        {/* A new resetKey after each save empties the boxes. */}
        {/* eslint-disable-next-line react-hooks/purity */}
        <ActionForm action={changePassword} resetKey={Date.now()} success="Password changed." className="flex flex-col gap-3">
          <Field label="Current password" name="current" type="password" required autoComplete="current-password" />
          <Field label="New password (at least 8 characters)" name="password" type="password" required minLength={8} autoComplete="new-password" />
          <div><button type="submit" className={primaryClass}>Change password</button></div>
        </ActionForm>
      </section>
    </>
  );
}
