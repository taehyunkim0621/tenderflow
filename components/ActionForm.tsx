"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import type { ActionState } from "@/types/action-state";

type ActionFormProps = {
  // A Server Action that takes the previous state and the submitted form.
  action: (previousState: ActionState, formData: FormData) => Promise<ActionState>;
  className?: string; // layout for the fields/buttons inside
  // Shown after the action works. Leave out where the result is obvious (a row disappears).
  success?: string;
  // When this changes, the fields start again from their new default values. Unlike a
  // "key" on the form itself, the form survives, so the success message is not lost.
  resetKey?: string | number;
  children: ReactNode; // the hidden inputs, select and button(s)
};

const initialState: ActionState = { error: null };

// A form that says what is happening, shows the action's error or success under itself,
// and locks while it runs.
export function ActionForm({ action, className, success, resetKey, children }: ActionFormProps) {
  // state      = what the action last returned
  // formAction = what to give <form action={...}>
  // isPending  = true while the action is running
  const [state, formAction, isPending] = useActionState(action, initialState);
  // True once the user changes something, so an old "Saved" does not sit next to new edits.
  const [edited, setEdited] = useState(false);
  // initialState is only returned before the first run.
  const succeeded = state !== initialState && !state.error && !isPending && !edited;

  return (
    <form
      action={formAction}
      onChange={() => setEdited(true)}
      // A plain button (not a submit) rearranges the form, which is an edit too.
      onClick={(event) => {
        if ((event.target as Element).closest('button[type="button"]:not([data-keeps-saved])')) setEdited(true);
      }}
      // React empties a form after its action runs, even when the action returns an
      // error, which would throw away what the user typed. So we send the form
      // ourselves. (`action` above still works before JavaScript has loaded.)
      onSubmit={(event) => {
        event.preventDefault();
        setEdited(false);
        // The second argument includes the clicked button's name and value ("intent").
        const { submitter } = event.nativeEvent as SubmitEvent;
        const formData = new FormData(event.currentTarget, submitter);
        startTransition(() => formAction(formData));
      }}
    >
      {/* A disabled <fieldset> disables every button and select inside it,
          which also stops accidental double clicks. */}
      {/* min-w-0: a fieldset otherwise refuses to be narrower than its widest content. */}
      <fieldset key={resetKey} disabled={isPending} className={`min-w-0 ${className ?? ""}`}>
        {children}
      </fieldset>
      {/* role="status" is read out by screen readers when the text changes. */}
      <p role="status" className="text-sm text-muted">
        {isPending && <span className="mt-1.5 block">Working…</span>}
        {succeeded && success && (
          <span className="mt-1.5 block font-medium text-status-quoted-fg">✓ {success}</span>
        )}
      </p>
      {state.error && (
        <p role="alert" className="mt-1.5 text-xs text-status-closing-fg">
          {state.error}
        </p>
      )}
    </form>
  );
}
