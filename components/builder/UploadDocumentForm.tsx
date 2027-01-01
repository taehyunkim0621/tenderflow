"use client";

import { useState, type FormEvent } from "react";
import { DocumentFields, PackageChecks } from "@/components/builder/DocumentFields";
import { Field } from "@/components/builder/fields";
import { FilePicker } from "@/components/builder/FilePicker";
import { finishUpload, startUpload } from "@/lib/builder/document-actions";
import { ACCEPTED_FILES, contentTypeFor, MAX_FILE_BYTES } from "@/lib/builder/upload-types";
import { createClient } from "@/lib/supabase/client";
import { primaryClass } from "@/components/styles";

// A client component because the file goes from the BROWSER straight to Storage.
// That is three steps in a row, so this cannot be a plain ActionForm.
export function UploadDocumentForm({ tenderId, revisionOf, packages = [] }: {
  tenderId: string;
  packages?: { id: string; name: string }[]; // offered as tick boxes for a new document
  revisionOf?: { id: string; currentLabel: string }; // set = a new revision of this document
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<string | null>(null); // the last file sent

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // we send it ourselves
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("file");
    if (!(file instanceof File)) return;

    const type = contentTypeFor(file.name);
    if (!type) return setError("Choose a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file.");
    if (file.size === 0) return setError("That file is empty.");
    if (file.size > MAX_FILE_BYTES) return setError("The file is larger than 50 MB.");

    setBusy(true);
    setError(null);
    setUploaded(null);
    try {
      // 1. Ask our server for permission. The file itself is left out of this request.
      formData.delete("file");
      formData.set("fileName", file.name);
      const started = await startUpload(formData);
      if (started.error !== null) return setError(started.error);

      // 2. Send the file to Storage, using the token for that one path.
      const sent = await createClient()
        .storage.from("tender-documents")
        .uploadToSignedUrl(started.path, started.token, new File([file], file.name, { type }));
      if (sent.error) return setError(`The upload failed: ${sent.error.message}`);

      // 3. Record the document.
      const finished = await finishUpload(tenderId, started.uploadId);
      if (finished.error !== null) return setError(finished.error);
      form.reset(); // also clears the file picker, through onReset below
      setUploaded(file.name);
    } catch {
      setError("The upload failed. Check your connection and try again.");
    } finally {
      setBusy(false); // runs however the steps above ended
    }
  }

  return (
    <form onSubmit={upload} onReset={() => setChosen(null)} className="mt-3">
      <fieldset disabled={busy} className="flex flex-col gap-3">
        <input type="hidden" name="tenderId" value={tenderId} />
        {revisionOf && <input type="hidden" name="documentId" value={revisionOf.id} />}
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
        {revisionOf ? (
          <Field label={`Revision name (current is ${revisionOf.currentLabel})`} name="label" required maxLength={20} />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <DocumentFields />
              <Field label="Revision" name="label" required maxLength={20} defaultValue="A" />
            </div>
            <PackageChecks packages={packages} />
          </>
        )}
        <Field label="Note (optional)" name="note" maxLength={500} />
        <div><button type="submit" className={primaryClass}>{busy ? "Uploading…" : revisionOf ? "Upload revision" : "Upload document"}</button></div>
      </fieldset>
      <p role="status" className="text-sm font-medium text-status-quoted-fg">
        {uploaded && <span className="mt-1.5 block">✓ Uploaded {uploaded}.</span>}
      </p>
      {error && <p role="alert" className="mt-1.5 text-xs text-status-closing-fg">{error}</p>}
    </form>
  );
}
