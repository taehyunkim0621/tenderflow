import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SiteHeader } from "@/components/SiteHeader";
import { requestPasswordReset } from "@/lib/auth/actions";

export const metadata = {
  title: "Forgot password | TenderFlow",
};

export default function ForgotPasswordPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">Forgot your password?</h1>
        <p className="mt-2 text-muted">We will email you a link to choose a new one.</p>

        <div className="mt-8 rounded-card border border-border bg-surface p-6">
          <ActionForm
            action={requestPasswordReset}
            success="If that address has an account, we have sent a link. Check your spam folder too."
            className="flex flex-col gap-3"
          >
            <input
              name="email"
              type="email"
              required
              aria-label="Email"
              placeholder="Your email"
              autoComplete="email"
              className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
            >
              Send reset link
            </button>
          </ActionForm>
        </div>

        <p className="mt-6 text-center text-sm text-muted">
          <Link href="/login" className="font-medium text-primary underline">
            Back to log in
          </Link>
        </p>
      </main>
    </>
  );
}
