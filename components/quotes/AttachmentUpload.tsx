"use client";

import { useState, type FormEvent } from "react";
import { FilePicker } from "@/components/builder/FilePicker";
import { ACCEPTED_FILES, contentTypeFor, MAX_FILE_BYTES } from "@/lib/builder/upload-types";
import { finishAttachment, startAttachment } from "@/lib/quotes/attachment-actions";
import { createClient } from "@/lib/supabase/client";

// Attaches one file to a package's draft quote, creating the draft if there is none. A client component for the same reason as
// UploadDocumentForm: the file goes from the browser straight to Storage.
export function AttachmentUpload({ tradePackageId, quoteId }: {
  tradePackageId: string;
  quoteId?: string; // the draft, if there is one
}) {
  const [chosen, setChosen] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!chosen) return;

    const type = contentTypeFor(chosen.name);
    if (!type) return setError("Choose a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file.");
    if (chosen.size === 0) return setError("That file is empty.");
    if (chosen.size > MAX_FILE_BYTES) return setError("The file is larger than 50 MB.");

    setBusy(true);
    setError(null);
    try {
      // 1. Permission, 2. the file itself, 3. check and record.
      const started = await startAttachment(tradePackageId, quoteId, chosen.name);
      if (started.error !== null) return setError(started.error);
      const sent = await createClient()
        .storage.from("quote-attachments")
        .uploadToSignedUrl(started.path, started.token, new File([chosen], chosen.name, { type }));
      if (sent.error) return setError(`The upload failed: ${sent.error.message}`);
      const finished = await finishAttachment(started.uploadId);
      if (finished.error !== null) return setError(finished.error);
      form.reset(); // clears the picker, through onReset below
    } catch {
      setError("The upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload} onReset={() => setChosen(null)} className="mt-2">
      <fieldset disabled={busy} className="flex flex-col items-start gap-2">
        <div className="w-full">
          <FilePicker
            label="Add a file (PDF, PNG, JPEG, Word or Excel, up to 50 MB)"
            accept={ACCEPTED_FILES}
            file={chosen}
            onChange={(file) => {
              setChosen(file);
              setError(null);
            }}
          />
        </div>
        <button type="submit" className="rounded-md border border-border bg-surface px-3 py-1.5 text-sm font-medium hover:bg-surface-muted">
          {busy ? "Uploading…" : "Attach file"}
        </button>
      </fieldset>
      {error && <p role="alert" className="mt-1.5 text-xs text-status-closing-fg">{error}</p>}
    </form>
  );
}
