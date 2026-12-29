"use client";

// A client component because printing is something only the browser can do.
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="rounded-md border border-gray-400 px-3 py-1.5 text-sm font-medium">
      Print or save as PDF
    </button>
  );
}
