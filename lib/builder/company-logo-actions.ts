"use server";

import { revalidatePath } from "next/cache";
import type { StartedUpload } from "@/lib/builder/document-actions";
import { removeFiles } from "@/lib/builder/files";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { checkUploadedFile } from "@/lib/files/check";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";

// The same two halves as a document upload: the image goes from the browser straight to
// Storage between them (see LogoUploadForm).
export async function startLogoUpload(fileName: string): Promise<StartedUpload> {
  await getCurrentHeadContractor();
  if (typeof fileName !== "string" || fileName.length > 255) {
    return { error: "That file name is too long." };
  }
  const supabase = await createClient();
  // The database function refuses anything but a PNG or JPEG name.
  const { data, error } = await supabase
    .rpc("start_logo_upload", { p_file_name: fileName })
    .single<{ upload_id: string; storage_path: string }>();
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not start the upload: ${error.message}`);
  }
  const signed = await supabase.storage.from("company-logos").createSignedUploadUrl(data.storage_path);
  if (signed.error) throw new Error(`Could not prepare the upload: ${signed.error.message}`);
  return { error: null, uploadId: data.upload_id, path: data.storage_path, token: signed.data.token };
}

export async function finishLogoUpload(uploadId: string): Promise<{ error: string | null }> {
  await getCurrentHeadContractor();
  if (!isUuid(uploadId)) return { error: "Upload not found. Try again." };
  const supabase = await createClient();
  // Row level security only returns our own company's uploads.
  const upload = await supabase
    .from("company_logo_uploads")
    .select("storage_path, file_name")
    .eq("id", uploadId)
    .maybeSingle<{ storage_path: string; file_name: string }>();
  if (upload.error) throw new Error(`Could not finish the upload: ${upload.error.message}`);
  if (!upload.data) return { error: "Upload not found. Try again." };

  const checked = await checkUploadedFile("company-logos", upload.data.storage_path, upload.data.file_name);
  if (checked === "missing") return { error: "The file did not arrive. Try again." };
  if (checked === "rejected") {
    return { error: "That file's contents do not match its type, so it was not accepted." };
  }
  const { data, error } = await supabase.rpc("finish_logo_upload", { p_upload_id: uploadId });
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not finish the upload: ${error.message}`);
  }
  await removeFiles(data, "company-logos"); // the logo this one replaced
  revalidatePath("/builder", "layout");
  return { error: null };
}

export async function deleteLogo(): Promise<ActionState> {
  await getCurrentHeadContractor();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_company_logo");
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not remove the logo: ${error.message}`);
  }
  await removeFiles(data, "company-logos");
  revalidatePath("/builder", "layout");
  return { error: null };
}
