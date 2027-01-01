// Tailwind class lists used in many places. Change one here and every button or field follows.
// For an extra class, add it to the string: className={`w-full ${primaryClass}`}

// Text boxes, drop-downs and text areas.
export const fieldClass = "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm";
// The ordinary button.
export const buttonClass =
  "rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted";
// The main action on a form or page.
export const primaryClass =
  "rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover";
// The clickable title of a fold-out (<details>) section.
export const summaryClass = "cursor-pointer text-sm text-muted hover:text-foreground";
