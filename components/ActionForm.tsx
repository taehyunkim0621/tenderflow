"use client";

import { startTransition, useActionState, type ReactNode } from "react";
import type { ActionState } from "@/types/action-state";

type ActionFormProps = {
  // A Server Action that takes the previous state and the submitted form.
  action: (previousState: ActionState, formData: FormData) => Promise<ActionState>;
  className?: string; // layout for the fields/buttons inside
  children: ReactNode; // the hidden inputs, select and button(s)
};

const initialState: ActionState = { error: null };

// A form that shows the action's error under itself and locks while it runs.
export function ActionForm({ action, className, children }: ActionFormProps) {
  // state      = what the action last returned
  // formAction = what to give <form action={...}>
  // isPending  = true while the action is running
  const [state, formAction, isPending] = useActionState(action, initialState);

  return (
    <form
      action={formAction}
      // React empties a form after its action runs, even when the action returns an
      // error, which would throw away what the user typed. So we send the form
      // ourselves. (`action` above still works before JavaScript has loaded.)
      onSubmit={(event) => {
        event.preventDefault();
        // The second argument includes the clicked button's name and value ("intent").
        const { submitter } = event.nativeEvent as SubmitEvent;
        const formData = new FormData(event.currentTarget, submitter);
        startTransition(() => formAction(formData));
      }}
    >
      {/* A disabled <fieldset> disables every button and select inside it,
          which also stops accidental double clicks. */}
      <fieldset disabled={isPending} className={className}>
        {children}
      </fieldset>
      {state.error && (
        <p role="alert" className="mt-1.5 text-xs text-status-closing-fg">
          {state.error}
        </p>
      )}
    </form>
  );
}
