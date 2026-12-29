"use client";

import { useState } from "react";
import { buttonClass } from "@/components/builder/fields";
import type { CoverDetails } from "@/lib/pdf/cover";

// Makes the PDF in the browser and downloads it. So far it is the cover page only.
export function CreatePdfButton({ details, fileName }: { details: CoverDetails; fileName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      // import() here, not at the top: the PDF library downloads only when you press this.
      const { createCoverPdf } = await import("@/lib/pdf/cover");
      const url = URL.createObjectURL(await createCoverPdf(details));
      // A temporary link, clicked for you, is how a page saves a file it made itself.
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (failure) {
      console.error(failure);
      setError("The PDF could not be created. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <button type="button" onClick={create} disabled={busy} className={buttonClass}>
        {busy ? "Creating…" : "Create PDF"}
      </button>
      <span className="text-muted">Cover page only, so far. Uses what you have saved.</span>
      {error && <p role="alert" className="w-full text-xs text-status-closing-fg">{error}</p>}
    </div>
  );
}
