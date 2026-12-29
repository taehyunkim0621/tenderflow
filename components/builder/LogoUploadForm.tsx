"use client";

import { useState, type FormEvent } from "react";
import { buttonClass } from "@/components/builder/fields";
import { FilePicker } from "@/components/builder/FilePicker";
import { finishLogoUpload, startLogoUpload } from "@/lib/builder/company-logo-actions";
import { contentTypeFor } from "@/lib/builder/upload-types";
import { createClient } from "@/lib/supabase/client";

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // the bucket refuses more than this too

// A client component because the image goes from the BROWSER straight to Storage.
export function LogoUploadForm({ replaces }: { replaces: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);
  const [saved, setSaved] = useState(false);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // we send it ourselves
    const form = event.currentTarget;
    if (!chosen) return;
    const contentType = contentTypeFor(chosen.name);
    if (contentType !== "image/png" && contentType !== "image/jpeg") {
      return setError("A logo must be a PNG or JPEG image.");
    }
    if (chosen.size === 0) return setError("That file is empty.");
    if (chosen.size > MAX_LOGO_BYTES) return setError("The image is larger than 2 MB.");

    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const started = await startLogoUpload(chosen.name);
      if (started.error !== null) return setError(started.error);
      const sent = await createClient()
        .storage.from("company-logos")
        .uploadToSignedUrl(started.path, started.token, new File([chosen], chosen.name, { type: contentType }));
      if (sent.error) return setError(`The upload failed: ${sent.error.message}`);
      const finished = await finishLogoUpload(started.uploadId);
      if (finished.error !== null) return setError(finished.error);
      form.reset();
      setSaved(true);
    } catch {
      setError("The upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={upload} onReset={() => setChosen(null)} className="mt-3">
      <fieldset disabled={busy} className="flex flex-col gap-3">
        <FilePicker
          label="PNG or JPEG, up to 2 MB"
          accept=".png,.jpg,.jpeg"
          file={chosen}
          onChange={(file) => {
            setChosen(file);
            setError(null);
            setSaved(false);
          }}
        />
        <div><button type="submit" className={buttonClass}>{busy ? "Uploading…" : replaces ? "Replace logo" : "Upload logo"}</button></div>
      </fieldset>
      <p role="status" className="text-sm font-medium text-status-quoted-fg">
        {saved && <span className="mt-1.5 block">✓ Logo saved.</span>}
      </p>
      {error && <p role="alert" className="mt-1.5 text-xs text-status-closing-fg">{error}</p>}
    </form>
  );
}
