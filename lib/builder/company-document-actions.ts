"use server";

import { revalidatePath } from "next/cache";
import { removeFiles } from "@/lib/builder/files";
import { FormError, id, optionalAmount, optionalText, requiredText } from "@/lib/builder/form";
import type { StartedUpload } from "@/lib/builder/document-actions";
import { contentTypeFor } from "@/lib/builder/upload-types";
import { COMPANY_DOCUMENT_TYPES } from "@/lib/company-document-types";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { checkUploadedFile } from "@/lib/files/check";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";

// The details typed about a document, named as the database functions expect.
function details(formData: FormData) {
  const expiry = optionalText(formData, "expiryDate");
  if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) throw new FormError("Enter a valid expiry date.");
  const number = optionalText(formData, "referenceNumber");
  if (number.length > 50) throw new FormError("The number must be 50 characters or fewer.");
  return {
    p_name: requiredText(formData, "name", "name", 200),
    p_reference_number: number,
    p_insurer: optionalText(formData, "insurer").slice(0, 200),
    p_name_insured: optionalText(formData, "nameInsured").slice(0, 200),
    p_sum_insured: optionalAmount(formData, "sumInsured"),
    p_expiry_date: expiry || null,
  };
}

// The same two halves as a tender upload: the file goes from the browser straight to
// Storage between them (see CompanyUploadForm).
export async function startCompanyUpload(formData: FormData): Promise<StartedUpload> {
  await getCurrentHeadContractor();
  let args: Record<string, unknown>;
  try {
    const type = COMPANY_DOCUMENT_TYPES.find((t) => t === formData.get("documentType"));
    if (!type) throw new Error("Invalid documentType.");
    const fileName = requiredText(formData, "fileName", "file name", 255);
    if (!contentTypeFor(fileName)) {
      return { error: "Choose a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file." };
    }
    args = {
      p_document_type: type,
      p_file_name: fileName,
      p_replaces_id: formData.has("replacesId") ? id(formData, "replacesId") : null,
      ...details(formData),
    };
  } catch (error) {
    if (error instanceof FormError) return { error: error.message };
    throw error;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("start_company_upload", args)
    .single<{ upload_id: string; storage_path: string }>();
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not start the upload: ${error.message}`);
  }
  const signed = await supabase.storage.from("company-documents").createSignedUploadUrl(data.storage_path);
  if (signed.error) throw new Error(`Could not prepare the upload: ${signed.error.message}`);
  return { error: null, uploadId: data.upload_id, path: data.storage_path, token: signed.data.token };
}

export async function finishCompanyUpload(uploadId: string): Promise<{ error: string | null }> {
  await getCurrentHeadContractor();
  if (!isUuid(uploadId)) return { error: "Upload not found. Try again." };
  const supabase = await createClient();
  // Row level security only returns our own company's uploads.
  const upload = await supabase
    .from("company_document_uploads")
    .select("storage_path, file_name")
    .eq("id", uploadId)
    .maybeSingle<{ storage_path: string; file_name: string }>();
  if (upload.error) throw new Error(`Could not finish the upload: ${upload.error.message}`);
  if (!upload.data) return { error: "Upload not found. Try again." };

  const checked = await checkUploadedFile("company-documents", upload.data.storage_path, upload.data.file_name);
  if (checked === "missing") return { error: "The file did not arrive. Try again." };
  if (checked === "rejected") {
    return { error: "That file's contents do not match its type, so it was not accepted." };
  }
  const { error } = await supabase.rpc("finish_company_upload", { p_upload_id: uploadId });
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not finish the upload: ${error.message}`);
  }
  revalidatePath("/builder", "layout");
  return { error: null };
}

export async function editCompanyDocument(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  let args: Record<string, unknown>;
  try {
    args = {
      p_document_id: id(formData, "documentId"),
      ...details(formData),
      p_seen_updated_at: formData.get("updatedAt"),
    };
  } catch (error) {
    if (error instanceof FormError) return { error: error.message };
    throw error;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("edit_company_document", args);
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not save the document: ${error.message}`);
  }
  revalidatePath("/builder", "layout");
  return { error: null };
}

export async function deleteCompanyDocument(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_company_document", {
    p_document_id: id(formData, "documentId"),
  });
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not remove the document: ${error.message}`);
  }
  await removeFiles(data, "company-documents");
  revalidatePath("/builder", "layout");
  return { error: null };
}
