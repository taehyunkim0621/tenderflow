import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata = {
  title: "Log in | TenderFlow",
};

export default function LoginPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-md flex-1 px-6 py-16">
        <h1 className="text-3xl font-bold">Log in</h1>
        <p className="mt-2 text-muted">Welcome back to TenderFlow.</p>

        <div className="mt-8 rounded-card border border-border bg-surface p-6">
          <AuthForm mode="login" />
        </div>

        <p className="mt-6 text-center text-sm text-muted">
          New to TenderFlow?{" "}
          <Link href="/signup" className="font-medium text-primary underline">
            Create an account
          </Link>
        </p>
      </main>
    </>
  );
}
