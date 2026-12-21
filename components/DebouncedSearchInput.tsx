"use client";

import { useRef } from "react";

type DebouncedSearchInputProps = {
  defaultValue?: string; // the search text currently in the URL
};

const DEBOUNCE_MS = 400;

// A search box that submits its parent <form> once the user stops typing.
export function DebouncedSearchInput({ defaultValue }: DebouncedSearchInputProps) {
  // Remembers the running timer between keystrokes. Changing a ref does not
  // re-render the component, which is what we want for a timer id.
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  return (
    <input
      id="q"
      name="q"
      type="search"
      placeholder="Project or head contractor"
      defaultValue={defaultValue}
      onChange={(event) => {
        const form = event.currentTarget.form; // the <form> this input sits in
        clearTimeout(timer.current); // cancel the previous keystroke's timer
        timer.current = setTimeout(() => form?.requestSubmit(), DEBOUNCE_MS);
      }}
      className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm"
    />
  );
}
