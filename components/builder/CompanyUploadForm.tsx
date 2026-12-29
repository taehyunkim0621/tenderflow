"use client";

import { useState, type FormEvent } from "react";
import { CompanyDocumentFields } from "@/components/builder/CompanyDocumentFields";
import { primaryClass } from "@/components/builder/fields";
import { FilePicker } from "@/components/builder/FilePicker";
import { finishCompanyUpload, startCompanyUpload } from "@/lib/builder/company-document-actions";
import { ACCEPTED_FILES, contentTypeFor, MAX_FILE_BYTES } from "@/lib/builder/upload-types";
import type { CompanyDocumentType } from "@/lib/company-document-types";
import type { CompanyDocument } from "@/lib/company-documents";
import { createClient } from "@/lib/supabase/client";

// A client component because the file goes from the BROWSER straight to Storage.
export function CompanyUploadForm({ type, renews }: {
  type: CompanyDocumentType;
  renews?: CompanyDocument; // set = the new certificate replacing this one
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<string | null>(null);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // we send it ourselves
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("file");
    if (!(file instanceof File)) return;

    const contentType = contentTypeFor(file.name);
    if (!contentType) return setError("Choose a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file.");
    if (file.size === 0) return setError("That file is empty.");
    if (file.size > MAX_FILE_BYTES) return setError("The file is larger than 50 MB.");

    setBusy(true);
    setError(null);
    setUploaded(null);
    try {
      // 1. Ask our server for permission. The file itself is left out.
      formData.delete("file");
      formData.set("fileName", file.name);
      const started = await startCompanyUpload(formData);
      if (started.error !== null) return setError(started.error);

      // 2. Send the file to Storage, using the token for that one path.
      const sent = await createClient()
        .storage.from("company-documents")
        .uploadToSignedUrl(started.path, started.token, new File([file], file.name, { type: contentType }));
      if (sent.error) return setError(`The upload failed: ${sent.error.message}`);

      // 3. The server checks the file, then records the document.
      const finished = await finishCompanyUpload(started.uploadId);
      if (finished.error !== null) return setError(finished.error);
      form.reset();
      setUploaded(file.name);
    } catch {
      setError("The upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload} onReset={() => setChosen(null)} className="mt-3">
      <fieldset disabled={busy} className="flex flex-col gap-3">
        <input type="hidden" name="documentType" value={type} />
        {renews && <input type="hidden" name="replacesId" value={renews.id} />}
        <FilePicker
          label="File (PDF, PNG, JPEG, Word or Excel, up to 50 MB)"
          accept={ACCEPTED_FILES}
          file={chosen}
          onChange={(file) => {
            setChosen(file);
            setError(null);
            setUploaded(null);
          }}
        />
        {/* A renewal starts with the old details, but the new certificate has a new date. */}
        <CompanyDocumentFields type={type} values={renews && { ...renews, expiryDate: undefined }} />
        <div><button type="submit" className={primaryClass}>{busy ? "Uploading…" : renews ? "Upload renewal" : "Upload document"}</button></div>
      </fieldset>
      <p role="status" className="text-sm font-medium text-status-quoted-fg">
        {uploaded && <span className="mt-1.5 block">✓ Uploaded {uploaded}.</span>}
      </p>
      {error && <p role="alert" className="mt-1.5 text-xs text-status-closing-fg">{error}</p>}
    </form>
  );
}
