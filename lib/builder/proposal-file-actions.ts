"use server";

import { revalidatePath } from "next/cache";
import type { StartedUpload } from "@/lib/builder/document-actions";
import { removeFiles } from "@/lib/builder/files";
import { contentTypeFor } from "@/lib/builder/upload-types";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { checkUploadedFile } from "@/lib/files/check";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";

// The list of files for a proposal. WHO may do what is enforced by the database functions.

function problem(error: { code?: string; message: string }, doing: string) {
  if (error.code === "P0001") return { error: error.message }; // raised by our own functions
  if (error.code === "23514") return { error: "Enter a name of up to 200 characters." };
  throw new Error(`Could not ${doing}: ${error.message}`);
}

export async function addProposalFile(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  const tenderId = String(formData.get("tenderId"));
  if (!isUuid(tenderId)) return { error: "Reload the page and try again." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_proposal_file", {
    p_tender_id: tenderId,
    p_title: String(formData.get("title") ?? ""),
  });
  if (error) return problem(error, "add the file");
  revalidatePath("/builder", "layout");
  return { error: null };
}

export async function deleteProposalFile(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  const fileId = String(formData.get("fileId"));
  if (!isUuid(fileId)) return { error: "Reload the page and try again." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_proposal_file", { p_file_id: fileId });
  if (error) return problem(error, "remove the file");
  await removeFiles(data, "proposal-files");
  revalidatePath("/builder", "layout");
  return { error: null };
}

export async function moveProposalFile(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentHeadContractor();
  const fileId = String(formData.get("fileId"));
  if (!isUuid(fileId)) return { error: "Reload the page and try again." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("move_proposal_file", {
    p_file_id: fileId,
    p_up: formData.get("direction") === "up",
  });
  if (error) return problem(error, "move the file");
  revalidatePath("/builder", "layout");
  return { error: null };
}

// The same two halves as other uploads: the file goes from the browser straight to Storage
// between them (see ProposalUploadForm).
export async function startProposalUpload(fileId: string, fileName: string): Promise<StartedUpload> {
  await getCurrentHeadContractor();
  if (!isUuid(fileId)) return { error: "Reload the page and try again." };
  if (typeof fileName !== "string" || fileName.length > 255) {
    return { error: "That file name is too long." };
  }
  if (!contentTypeFor(fileName)) {
    return { error: "Choose a PDF, PNG, JPEG, Word (.docx) or Excel (.xlsx) file." };
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("start_proposal_upload", { p_file_id: fileId, p_file_name: fileName })
    .single<{ upload_id: string; storage_path: string }>();
  if (error) return problem(error, "start the upload");
  const signed = await supabase.storage.from("proposal-files").createSignedUploadUrl(data.storage_path);
  if (signed.error) throw new Error(`Could not prepare the upload: ${signed.error.message}`);
  return { error: null, uploadId: data.upload_id, path: data.storage_path, token: signed.data.token };
}

export async function finishProposalUpload(uploadId: string): Promise<{ error: string | null }> {
  await getCurrentHeadContractor();
  if (!isUuid(uploadId)) return { error: "Upload not found. Try again." };
  const supabase = await createClient();
  // Row level security only returns our own company's uploads.
  const upload = await supabase
    .from("proposal_file_uploads")
    .select("storage_path, file_name")
    .eq("id", uploadId)
    .maybeSingle<{ storage_path: string; file_name: string }>();
  if (upload.error) throw new Error(`Could not finish the upload: ${upload.error.message}`);
  if (!upload.data) return { error: "Upload not found. Try again." };

  const checked = await checkUploadedFile("proposal-files", upload.data.storage_path, upload.data.file_name);
  if (checked === "missing") return { error: "The file did not arrive. Try again." };
  if (checked === "rejected") {
    return { error: "That file's contents do not match its type, so it was not accepted." };
  }
  const { data, error } = await supabase.rpc("finish_proposal_upload", { p_upload_id: uploadId });
  if (error) return problem(error, "finish the upload");
  await removeFiles(data, "proposal-files"); // the file this one replaced
  revalidatePath("/builder", "layout");
  return { error: null };
}
