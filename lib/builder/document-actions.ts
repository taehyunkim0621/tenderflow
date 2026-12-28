"use server";

import { revalidatePath } from "next/cache";
import { removeFiles } from "@/lib/builder/files";
import { FormError, id, optionalText, requiredText } from "@/lib/builder/form";
import { contentTypeFor } from "@/lib/builder/upload-types";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { checkUploadedFile } from "@/lib/files/check";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/types/action-state";
import { DOCUMENT_CATEGORIES } from "@/types/document";
import { isUuid } from "@/lib/uuid";

// The two server halves of an upload. The file itself never passes through here: the
// browser sends it straight to Storage between these two calls (see UploadDocumentForm).

export type StartedUpload =
  | { error: string }
  | { error: null; uploadId: string; path: string; token: string };

// The ticked boxes. Anything that is not an id is a forged request and is dropped;
// the database checks that each one belongs to this tender.
function tickedPackages(formData: FormData) {
  return formData.getAll("packageId").filter(isUuid);
}

function newDocumentDetails(formData: FormData) {
  const category = DOCUMENT_CATEGORIES.find((c) => c === formData.get("category"));
  if (!category) throw new FormError("Choose the category.");
  return {
    p_title: requiredText(formData, "title", "title", 200),
    p_category: category,
    p_document_number: optionalText(formData, "documentNumber").slice(0, 50),
  };
}

// A new document also needs to say what it is; a revision keeps its document's details.
function newDocumentFields(formData: FormData) {
  return { ...newDocumentDetails(formData), p_package_ids: tickedPackages(formData) };
}

export async function startUpload(formData: FormData): Promise<StartedUpload> {
  await getCurrentHeadContractor();

  // A "documentId" means a new revision of that document; otherwise it is a new document.
  const revision = formData.has("documentId");
  let args: Record<string, unknown>;
  try {
    // The browser checks this too, but a request can be made without our page.
    if (!contentTypeFor(requiredText(formData, "fileName", "file name", 255).trim())) {
      return { error: "Choose a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file." };
    }
    args = {
      p_tender_id: id(formData, "tenderId"),
      p_label: requiredText(formData, "label", "revision", 20),
      p_file_name: requiredText(formData, "fileName", "file name", 255),
      p_note: optionalText(formData, "note").slice(0, 500),
      ...(revision ? { p_document_id: id(formData, "documentId") } : newDocumentFields(formData)),
    };
  } catch (error) {
    if (error instanceof FormError) return { error: error.message };
    throw error;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc(revision ? "start_revision_upload" : "start_document_upload", args)
    .single<{ upload_id: string; storage_path: string }>();
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not start the upload: ${error.message}`);
  }

  // A link for writing ONE file to ONE path. Storage allows us to create it only because
  // the database just recorded that path for our company.
  const signed = await supabase.storage
    .from("tender-documents")
    .createSignedUploadUrl(data.storage_path);
  if (signed.error) throw new Error(`Could not prepare the upload: ${signed.error.message}`);

  return { error: null, uploadId: data.upload_id, path: data.storage_path, token: signed.data.token };
}

export async function finishUpload(tenderId: string, uploadId: string): Promise<{ error: string | null }> {
  await getCurrentHeadContractor();
  const supabase = await createClient();
  // Which file is this? Row level security only returns our own company's uploads.
  if (!isUuid(tenderId) || !isUuid(uploadId)) return { error: "Upload not found. Try again." };
  const upload = await supabase
    .from("document_uploads")
    .select("storage_path, file_name")
    .eq("id", uploadId)
    .eq("tender_id", tenderId)
    .maybeSingle<{ storage_path: string; file_name: string }>();
  if (upload.error) throw new Error(`Could not finish the upload: ${upload.error.message}`);
  if (!upload.data) return { error: "Upload not found. Try again." };

  // Look inside the file before it can become a document.
  const checked = await checkUploadedFile("tender-documents", upload.data.storage_path, upload.data.file_name);
  if (checked === "missing") return { error: "The file did not arrive. Try again." };
  if (checked === "rejected") {
    return { error: "That file's contents do not match its type, so it was not accepted." };
  }

  // The database checks the ids, the company and that the file really arrived and passed.
  const { error } = await supabase.rpc("finish_document_upload", {
    p_tender_id: tenderId,
    p_upload_id: uploadId,
  });
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not finish the upload: ${error.message}`);
  }
  revalidatePath("/builder", "layout");
  return { error: null };
}

export async function deleteDocument(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_document", {
    p_tender_id: id(formData, "tenderId"),
    p_document_id: id(formData, "documentId"),
  });
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not delete the document: ${error.message}`);
  }
  await removeFiles(data);
  revalidatePath("/builder", "layout");
  return { error: null };
}

export async function editDocument(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  let args: Record<string, unknown>;
  try {
    args = {
      p_tender_id: id(formData, "tenderId"),
      p_document_id: id(formData, "documentId"),
      ...newDocumentDetails(formData),
      p_package_ids: tickedPackages(formData),
      p_seen_updated_at: formData.get("updatedAt"),
    };
  } catch (error) {
    if (error instanceof FormError) return { error: error.message };
    throw error;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("edit_document", args);
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not save the document: ${error.message}`);
  }
  revalidatePath("/builder", "layout");
  return { error: null };
}

export async function withdrawDocument(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_document", {
    p_tender_id: id(formData, "tenderId"),
    p_document_id: id(formData, "documentId"),
    // Empty = the whole document.
    p_revision_id: formData.get("revisionId") ? id(formData, "revisionId") : null,
  });
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not withdraw the document: ${error.message}`);
  }
  revalidatePath("/builder", "layout");
  return { error: null };
}
