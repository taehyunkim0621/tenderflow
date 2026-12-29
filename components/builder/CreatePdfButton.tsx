"use client";

import { useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/builder/fields";
import type { Skipped } from "@/lib/pdf/attachments";
import type { ProposalContent } from "@/lib/pdf/content";

// Everything the form would send if saved now, in order, as one string to compare.
const snapshot = (form: HTMLFormElement) => JSON.stringify([...new FormData(form)]);

// Makes the PDF in the browser and downloads it. It sits inside the proposal form, and waits
// while the form differs from what is saved, because the PDF prints the saved version.
export function CreatePdfButton({ content, fileName }: { content: ProposalContent; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<Skipped[]>([]);
  const [unsaved, setUnsaved] = useState(false);
  const marker = useRef<HTMLDivElement>(null);

  // An effect because we subscribe to the form's own events. Saving starts the form's fields
  // again (see resetKey), so this runs again and remembers the newly saved version.
  useEffect(() => {
    const form = marker.current?.closest("form");
    if (!form) return;
    const saved = snapshot(form);
    // "setTimeout" waits for the screen to update first, such as a section moving up.
    const compare = () => setTimeout(() => setUnsaved(snapshot(form) !== saved));
    const events = ["input", "change", "click"];
    events.forEach((event) => form.addEventListener(event, compare));
    return () => events.forEach((event) => form.removeEventListener(event, compare));
  }, []);

  async function create() {
    setBusy(true);
    setError(null);
    setSkipped([]);
    try {
      // import() here, not at the top: the PDF library downloads only when you press this.
      const { createProposalPdf } = await import("@/lib/pdf/proposal");
      const pdf = await createProposalPdf(content);
      setSkipped(pdf.skipped);
      const url = URL.createObjectURL(pdf.blob);
      // A temporary link, clicked for you, is how a page saves a file it made itself.
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (failure) {
      console.error(failure);
      setError("The PDF could not be created. Reload the page and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={marker} className="flex flex-wrap items-center gap-3 text-sm">
      {/* "data-keeps-saved": pressing this changes nothing, so "Proposal saved" stays. */}
      <button type="button" data-keeps-saved onClick={create} disabled={busy || unsaved}
        className={`${buttonClass} disabled:cursor-not-allowed disabled:opacity-40`}>
        {busy ? "Creating…" : "Create PDF"}
      </button>
      <span className={unsaved ? "font-semibold text-status-closing-fg" : "text-muted"}>
        {unsaved ? "Save your changes first (button at the bottom)." : "Uses what you have saved."}
      </span>
      {error && <p role="alert" className="w-full text-xs text-status-closing-fg">{error}</p>}
      {skipped.length > 0 && (
        <div role="alert" className="w-full rounded-md bg-status-closing-bg px-3 py-2 text-status-closing-fg">
          <p className="font-semibold">Not in the PDF. Send these separately:</p>
          <ul className="mt-1 list-disc pl-5">
            {skipped.map((item, i) => <li key={i}>{item.title}: {item.reason}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
