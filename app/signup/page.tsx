import { Suspense } from "react";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { SiteHeader } from "@/components/SiteHeader";
import { createClient } from "@/lib/supabase/server";
import { firstValue } from "@/lib/search-params";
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

// Three cases: a normal signup, a working invite link, or a broken one.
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

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data) {
    return (
      <SignupCard title="You're already logged in" intro="Invite links are for new accounts.">
        <p className="text-sm">Log out, then open the invite link again.</p>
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
