"use client";

import { useState } from "react";
import { buttonClass } from "@/components/builder/fields";
import { FilePicker } from "@/components/builder/FilePicker";
import { finishProposalUpload, startProposalUpload } from "@/lib/builder/proposal-file-actions";
import { ACCEPTED_FILES, contentTypeFor, MAX_FILE_BYTES } from "@/lib/builder/upload-types";
import { createClient } from "@/lib/supabase/client";

// A client component because the file goes from the BROWSER straight to Storage.
// Not a <form>: it sits inside the proposal form, and forms cannot be nested.
export function ProposalUpload({ fileId, replaces }: { fileId: string; replaces: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);

  // Changing this gives a fresh, empty file input after an upload.
  const [round, setRound] = useState(0);

  async function upload() {
    if (!chosen) return;
    const contentType = contentTypeFor(chosen.name);
    if (!contentType) return setError("Choose a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file.");
    if (chosen.size === 0) return setError("That file is empty.");
    if (chosen.size > MAX_FILE_BYTES) return setError("The file is larger than 50 MB.");

    setBusy(true);
    setError(null);
    try {
      const started = await startProposalUpload(fileId, chosen.name);
      if (started.error !== null) return setError(started.error);
      const sent = await createClient()
        .storage.from("proposal-files")
        .uploadToSignedUrl(started.path, started.token, new File([chosen], chosen.name, { type: contentType }));
      if (sent.error) return setError(`The upload failed: ${sent.error.message}`);
      const finished = await finishProposalUpload(started.uploadId);
      if (finished.error !== null) return setError(finished.error);
      setChosen(null); // the new file name now shows on the line
      setRound((n) => n + 1);
    } catch {
      setError("The upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      <div className="w-full">
        <FilePicker
          key={round}
          bare
          label="PDF, PNG, JPEG, Word or Excel, up to 50 MB"
          accept={ACCEPTED_FILES}
          file={chosen}
          onChange={(file) => {
            setChosen(file);
            setError(null);
          }}
        />
      </div>
      <button type="button" disabled={busy || !chosen} onClick={upload} className={`${buttonClass} disabled:opacity-50`}>
        {busy ? "Uploading…" : replaces ? "Replace file" : "Attach file"}
      </button>
      {error && <p role="alert" className="text-xs text-status-closing-fg">{error}</p>}
    </div>
  );
}
