import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { SiteHeader } from "@/components/SiteHeader";
import { requestPasswordReset } from "@/lib/auth/actions";
import { fieldClass, primaryClass } from "@/components/styles";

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
              className={fieldClass}
            />
            <button
              type="submit"
              className={primaryClass}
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
