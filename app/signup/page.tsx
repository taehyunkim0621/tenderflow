import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = {
  title: "Sign up | TenderFlow",
};

export default function SignupPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">Create your account</h1>
        <p className="mt-2 text-muted">
          Sign up your subcontracting company. You will be its first administrator.
        </p>

        <div className="mt-8 rounded-card border border-border bg-surface p-6">
          <AuthForm mode="signup" />
        </div>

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
