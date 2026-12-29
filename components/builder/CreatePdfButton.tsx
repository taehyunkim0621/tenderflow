"use client";

import { useState } from "react";
import { buttonClass } from "@/components/builder/fields";
import type { ProposalContent } from "@/lib/pdf/content";

// Makes the PDF in the browser and downloads it.
export function CreatePdfButton({ content, fileName }: { content: ProposalContent; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      // import() here, not at the top: the PDF library downloads only when you press this.
      const { createProposalPdf } = await import("@/lib/pdf/proposal");
      const url = URL.createObjectURL(await createProposalPdf(content));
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
      <span className="text-muted">Uses what you have saved. Certificates and files are not attached yet.</span>
      {error && <p role="alert" className="w-full text-xs text-status-closing-fg">{error}</p>}
    </div>
  );
}
