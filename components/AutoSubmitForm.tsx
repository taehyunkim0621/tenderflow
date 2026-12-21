"use client";

import Form from "next/form";
import { useRef, type ReactNode } from "react";

type AutoSubmitFormProps = {
  action: string; // where the form sends its values, e.g. "/tenders"
  className?: string;
  children: ReactNode; // the fields; these can be server components
};

const SEARCH_DEBOUNCE_MS = 400;

// A form that submits itself whenever one of its fields changes.
export function AutoSubmitForm({ action, className, children }: AutoSubmitFormProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  return (
    <Form
      action={action}
      className={className}
      replace
      scroll={false}
      // A change in any field inside the form "bubbles up" to this handler.
      onChange={(event) => {
        const form = event.currentTarget;
        clearTimeout(timer.current); // cancel any wait that is still running

        const isTextBox =
          event.target instanceof HTMLInputElement && event.target.type === "search";

        if (isTextBox) {
          // Typing: wait until the user pauses.
          timer.current = setTimeout(() => form.requestSubmit(), SEARCH_DEBOUNCE_MS);
        } else {
          // A dropdown is one deliberate choice: submit straight away.
          form.requestSubmit();
        }
      }}
    >
      {children}
    </Form>
  );
}

// Resets every field in the form, then submits it.
// Fields keep the value typed into them (defaultValue only applies when a field
// is first created), so after "clear" we have to blank them ourselves.
export function ClearFiltersButton() {
  return (
    <button
      type="button" // without this, a button inside a form would submit it
      onClick={(event) => {
        const form = event.currentTarget.form;
        if (!form) return;

        for (const field of Array.from(form.elements)) {
          if (field instanceof HTMLSelectElement) {
            field.selectedIndex = 0; // the first option is always the default
          } else if (field instanceof HTMLInputElement && field.type === "search") {
            field.value = "";
          }
        }
        form.requestSubmit();
      }}
      className="text-sm text-muted hover:text-foreground"
    >
      Clear filters
    </button>
  );
}
