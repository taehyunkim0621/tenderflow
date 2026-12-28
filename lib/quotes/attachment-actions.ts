"use server";

import { contentTypeFor } from "@/lib/builder/upload-types";
import { getCurrentSubcontractorId } from "@/lib/current-organisation";
import { checkUploadedFile } from "@/lib/files/check";
import { QUOTE_BUCKET, removeQuoteFiles } from "@/lib/quotes/files";
import { createClient } from "@/lib/supabase/server";
import { refreshTrackingPages } from "@/lib/tracking/shared";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";

// The two server halves of attaching a file; the file itself goes from the browser straight to
// Storage in between (see components/quotes/AttachmentUpload).

export type StartedAttachment =
  | { error: string }
  | { error: null; uploadId: string; path: string; token: string };

// quoteId is the draft to attach to, or undefined when there is no draft yet.
export async function startAttachment(
  tradePackageId: string,
  quoteId: string | undefined,
  fileName: string,
): Promise<StartedAttachment> {
  const organisationId = await getCurrentSubcontractorId();
  if (!isUuid(tradePackageId) || (quoteId !== undefined && !isUuid(quoteId))) {
    return { error: "Quote not found." };
  }
  // Checked before a draft is made for it.
  if (!contentTypeFor(fileName.trim())) {
    return { error: "Choose a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file." };
  }

  const supabase = await createClient();

  // A file belongs to a quote, so the first file creates an empty draft to hold it.
  if (!quoteId) {
    const saved = await supabase.rpc("save_quote", {
      p_trade_package_id: tradePackageId,
      p_amount: null,
      p_notes: null,
      p_submit: false,
      p_seen_updated_at: null, // "there was no draft": refused if a colleague just made one
    });
    if (saved.error) {
      if (saved.error.code === "P0001") return { error: saved.error.message };
      throw new Error(`Could not start a draft: ${saved.error.message}`);
    }
    refreshTrackingPages(); // the page now has a draft, even if the file turns out to be bad
    const draft = await supabase
      .from("quotes")
      .select("id")
      .eq("organisation_id", organisationId)
      .eq("trade_package_id", tradePackageId)
      .eq("status", "DRAFT")
      .single<{ id: string }>();
    if (draft.error) throw new Error(`Could not start a draft: ${draft.error.message}`);
    quoteId = draft.data.id;
  }
  const { data, error } = await supabase
    .rpc("start_quote_upload", { p_quote_id: quoteId, p_file_name: fileName })
    .single<{ upload_id: string; storage_path: string }>();
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not start the upload: ${error.message}`);
  }

  const signed = await supabase.storage.from(QUOTE_BUCKET).createSignedUploadUrl(data.storage_path);
  if (signed.error) throw new Error(`Could not prepare the upload: ${signed.error.message}`);

  return { error: null, uploadId: data.upload_id, path: data.storage_path, token: signed.data.token };
}

export async function finishAttachment(uploadId: string): Promise<{ error: string | null }> {
  await getCurrentSubcontractorId();
  if (!isUuid(uploadId)) return { error: "Upload not found. Try again." };

  const supabase = await createClient();
  // Row level security only returns our own company's uploads.
  const upload = await supabase
    .from("quote_uploads")
    .select("storage_path, file_name")
    .eq("id", uploadId)
    .maybeSingle<{ storage_path: string; file_name: string }>();
  if (upload.error) throw new Error(`Could not finish the upload: ${upload.error.message}`);
  if (!upload.data) return { error: "Upload not found. Try again." };

  const checked = await checkUploadedFile(QUOTE_BUCKET, upload.data.storage_path, upload.data.file_name);
  if (checked === "missing") return { error: "The file did not arrive. Try again." };
  if (checked === "rejected") {
    return { error: "That file's contents do not match its type, so it was not accepted." };
  }

  const { error } = await supabase.rpc("finish_quote_upload", { p_upload_id: uploadId });
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not finish the upload: ${error.message}`);
  }
  refreshTrackingPages();
  return { error: null };
}

// The form sends: "attachmentId".
export async function removeAttachment(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentSubcontractorId();
  const attachmentId = formData.get("attachmentId");
  if (!isUuid(attachmentId)) throw new Error("Invalid file id.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remove_quote_attachment", { p_attachment_id: attachmentId });
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not remove the file: ${error.message}`);
  }
  await removeQuoteFiles([data as string]);
  refreshTrackingPages();
  return { error: null };
}
