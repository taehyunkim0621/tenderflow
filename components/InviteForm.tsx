"use client";

import { useActionState } from "react";
import { createInvitation } from "@/lib/team/actions";
import type { InviteFormState } from "@/types/team";

const initialState: InviteFormState = { error: null, email: "", invitePath: null };

// A client component because the one-time link comes back from the action and is only
// held here, in the browser: it cannot be fetched again later.
export function InviteForm() {
  const [state, formAction, isPending] = useActionState(createInvitation, initialState);

  return (
    <div>
      <form action={formAction} className="flex flex-wrap items-end gap-3">
        <div className="grow">
          <label htmlFor="invite-email" className="mb-1 block text-sm text-muted">
            Colleague&apos;s email
          </label>
          <input
            id="invite-email"
            name="email"
            type="email"
            required
            defaultValue={state.invitePath ? "" : state.email}
            className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
        >
          Create invite link
        </button>
      </form>

      {state.error && (
        <p role="alert" className="mt-2 text-sm text-status-closing-fg">
          {state.error}
        </p>
      )}

      {state.invitePath && (
        <div className="mt-4 rounded-md bg-surface-muted p-3 text-sm">
          <p>
            Send this link to <span className="font-medium">{state.email}</span>. It works once,
            for 7 days, and is only shown now.
          </p>
          <input
            readOnly
            aria-label="Invite link"
            // window exists here: this only renders after the action has run in the browser.
            value={`${window.location.origin}${state.invitePath}`}
            onFocus={(event) => event.target.select()}
            className="mt-2 w-full rounded-md border border-border bg-surface px-3 py-2 text-xs"
          />
        </div>
      )}
    </div>
  );
}
