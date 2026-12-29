import "server-only";

import { contentMatchesName } from "@/lib/files/signatures";
import { createAdminClient } from "@/lib/supabase/admin";

// Reads an uploaded file and, if its contents match its name, records that it passed. The
// database refuses to add a file that has not been recorded. A failing file is deleted.
//
// The caller must already have checked that this path belongs to the signed-in user.
export async function checkUploadedFile(
  bucket: "tender-documents" | "quote-attachments" | "company-documents" | "company-logos" | "proposal-files",
  path: string,
  fileName: string,
): Promise<"ok" | "missing" | "rejected"> {
  const admin = createAdminClient();

  // The fingerprint is read BEFORE the contents: if someone swaps the file while we look,
  // the fingerprints no longer match and the database refuses it.
  const { data: etag, error } = await admin.rpc("stored_file_etag", { p_path: path });
  if (error) throw new Error(`Could not check the file: ${error.message}`);
  if (!etag) return "missing";

  const link = await admin.storage.from(bucket).createSignedUrl(path, 60);
  if (link.error) throw new Error(`Could not check the file: ${link.error.message}`);

  // Fetch only the bytes we need, not the whole file.
  const passed = await contentMatchesName(fileName, async (from, to) => {
    const range = from < 0 ? `bytes=${from}` : `bytes=${from}-${to}`;
    const response = await fetch(link.data.signedUrl, { headers: { range }, cache: "no-store" });
    if (response.status !== 206 && response.status !== 200) {
      throw new Error(`Could not read the file (${response.status}).`);
    }
    return new Uint8Array(await response.arrayBuffer());
  });

  if (!passed) {
    await admin.storage.from(bucket).remove([path]);
    return "rejected";
  }
  const recorded = await admin.rpc("record_checked_file", { p_path: path, p_etag: etag });
  if (recorded.error) throw new Error(`Could not record the file check: ${recorded.error.message}`);
  return "ok";
}
