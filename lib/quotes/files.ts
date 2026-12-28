import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";

export const QUOTE_BUCKET = "quote-attachments";

// Deletes stored files. Users have no permission to delete in this bucket, so this uses the
// secret key: only pass paths the database has just confirmed were the caller's own draft.
export async function removeQuoteFiles(paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await createAdminClient().storage.from(QUOTE_BUCKET).remove(paths);
  // The record is already gone and nobody can reach the file, so just note the leftover.
  if (error) console.error(`Could not delete quote files: ${error.message}`);
}
