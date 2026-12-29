"use client";

import { useState } from "react";
import { buttonClass } from "@/components/builder/fields";
import type { Skipped } from "@/lib/pdf/attachments";
import type { ProposalContent } from "@/lib/pdf/content";

// Makes the PDF in the browser and downloads it.
export function CreatePdfButton({ content, fileName }: { content: ProposalContent; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<Skipped[]>([]);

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
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <button type="button" onClick={create} disabled={busy} className={buttonClass}>
        {busy ? "Creating…" : "Create PDF"}
      </button>
      <span className="text-muted">Uses what you have saved.</span>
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
