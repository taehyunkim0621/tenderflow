"use client";

import Link from "next/link";
import { useActionState } from "react";
import { GoogleButton } from "@/components/GoogleButton";
import { login, signup } from "@/lib/auth/actions";
import type { AuthFormState } from "@/types/auth";

type AuthFormProps = {
  mode: "login" | "signup";
  invite?: { token: string; email: string }; // set when joining through an invite link
  next?: string; // the page to return to after logging in
};

const initialState: AuthFormState = { error: null, email: "", companyName: "" };

const fieldClass =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";

export function AuthForm({ mode, invite, next }: AuthFormProps) {
  const isSignup = mode === "signup";

  // useActionState connects a form to a Server Action:
  //   state     = what the action last returned (errors, what was typed)
  //   formAction = pass it to <form action={...}>
  //   isPending  = true while the action is running
  const [state, formAction, isPending] = useActionState(
    isSignup ? signup : login,
    initialState,
  );

  // Someone invited comes back to the invite link, where they press "Join company".
  const googleNext = invite ? `/signup?invite=${encodeURIComponent(invite.token)}` : next;

  return (
    // <>...</> groups two forms without adding an element. A form cannot go inside a form.
    <>
    <GoogleButton next={googleNext} />
    <p className="my-4 text-center text-sm text-muted">or</p>
    <form action={formAction} className="flex flex-col gap-4">
      {state.error && (
        <p
          role="alert"
          className="rounded-md bg-status-closing-bg px-3 py-2 text-sm text-status-closing-fg"
        >
          {state.error}
        </p>
      )}

      {invite && <input type="hidden" name="inviteToken" value={invite.token} />}
      {next && <input type="hidden" name="next" value={next} />}

      {isSignup && !invite && (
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
            defaultValue={state.companyName}
            className={fieldClass}
          />
        </div>
      )}

      <div>
        <label htmlFor="email" className="mb-1 block text-sm text-muted">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          // The invite only works for this address, so it cannot be edited.
          defaultValue={invite?.email ?? state.email}
          readOnly={Boolean(invite)}
          className={fieldClass}
        />
      </div>

      <div>
        {!isSignup && (
          <Link href="/auth/forgot" className="float-right text-sm text-primary underline">
            Forgot password?
          </Link>
        )}
        <label htmlFor="password" className="mb-1 block text-sm text-muted">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          minLength={isSignup ? 8 : undefined}
          autoComplete={isSignup ? "new-password" : "current-password"}
          className={fieldClass}
        />
        {isSignup && (
          <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
        )}
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
      >
        {isPending ? "Please wait…" : isSignup ? "Create account" : "Log in"}
      </button>
    </form>
    </>
  );
}
