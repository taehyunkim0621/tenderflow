import { createClient } from "@/lib/supabase/server";

// Removes stored files whose records have just been deleted. Not a Server Action: only
// our own server code may call it, with paths the database returned.
export async function removeFiles(
  paths: unknown,
  bucket: "tender-documents" | "company-documents" | "company-logos" | "proposal-files" = "tender-documents",
) {
  if (!Array.isArray(paths) || paths.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(bucket).remove(paths as string[]);
  // The records are already gone, so nobody can open these. Note it and carry on.
  if (error) console.error(`Could not remove stored files: ${error.message}`);
}
