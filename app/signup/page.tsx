import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { AuthForm } from "@/components/AuthForm";
import { SiteHeader } from "@/components/SiteHeader";
import { createClient } from "@/lib/supabase/server";
import { firstValue } from "@/lib/search-params";
import { joinCompany } from "@/lib/team/actions";
import { getInvitationPreview } from "@/lib/team/queries";

export const metadata = {
  title: "Sign up | TenderFlow",
};

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        {/* ?invite=... is only known per request, so it is read inside Suspense. */}
        <Suspense fallback={<p className="text-muted">Loading…</p>}>
          <SignupContent searchParams={searchParams} />
        </Suspense>

        <p className="mt-6 text-center text-sm text-muted">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-primary underline">
            Log in
          </Link>
        </p>
      </main>
    </>
  );
}

// A normal signup, or an invite link: broken, for a new person, or for someone signed in.
async function SignupContent({
  searchParams,
}: {
  searchParams: PageProps<"/signup">["searchParams"];
}) {
  const token = firstValue((await searchParams).invite);

  if (!token) {
    return (
      <SignupCard
        title="Create your account"
        intro="Sign up your subcontracting company. You will be its first administrator."
      >
        <AuthForm mode="signup" />
      </SignupCard>
    );
  }

  const invitation = await getInvitationPreview(token);
  if (!invitation) {
    return (
      <SignupCard title="This invite link doesn't work" intro="It may have been used or expired.">
        <p className="text-sm">Ask your company&apos;s admin for a new one.</p>
      </SignupCard>
    );
  }

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data) {
    // Can this signed-in person accept? Only with no company, and only their own invite.
    const { data: profile, error } = await supabase
      .from("users")
      .select("id")
      .eq("id", data.claims.sub)
      .maybeSingle();
    if (error) throw new Error(`Could not load your account: ${error.message}`);

    if (profile) {
      return (
        <SignupCard title="You're already in a company" intro="An account can only belong to one.">
          <p className="text-sm">
            If this invite is for someone else, log out and open the link again.
          </p>
        </SignupCard>
      );
    }
    if (String(data.claims.email).toLowerCase() !== invitation.email) {
      return (
        <SignupCard title="This invite is for another email" intro={`It was sent to ${invitation.email}.`}>
          <p className="text-sm">Log out, then open the link again.</p>
        </SignupCard>
      );
    }
    return (
      <SignupCard
        title={`Join ${invitation.organisationName}`}
        intro="You'll share this company's tenders and quotes."
      >
        <ActionForm action={joinCompany}>
          <input type="hidden" name="inviteToken" value={token} />
          <button
            type="submit"
            className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
          >
            Join company
          </button>
        </ActionForm>
      </SignupCard>
    );
  }

  return (
    <SignupCard
      title={`Join ${invitation.organisationName}`}
      intro="Create your account to share this company's tenders and quotes."
    >
      <AuthForm mode="signup" invite={{ token, email: invitation.email }} />
    </SignupCard>
  );
}

function SignupCard({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="mt-2 text-muted">{intro}</p>
      <div className="mt-8 rounded-card border border-border bg-surface p-6">{children}</div>
    </>
  );
}
