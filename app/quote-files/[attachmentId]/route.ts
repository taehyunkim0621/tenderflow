import type { NextRequest } from "next/server";
import { getCurrentOrganisation } from "@/lib/current-organisation";
import { QUOTE_BUCKET } from "@/lib/quotes/files";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

// GET /quote-files/<attachmentId> -> download the file, for the company that wrote the quote or
// the head contractor who received it. The database decides, and the link lasts one minute.
export async function GET(_request: NextRequest, ctx: RouteContext<"/quote-files/[attachmentId]">) {
  const { attachmentId } = await ctx.params;
  await getCurrentOrganisation(); // not signed in? to /login
  if (!isUuid(attachmentId)) return notFound();

  const supabase = await createClient();
  const { data: file, error } = await supabase
    .rpc("quote_file", { p_attachment_id: attachmentId })
    .maybeSingle<{ storage_path: string; file_name: string }>();
  if (error) return new Response("Could not load the file.", { status: 500 });
  if (!file) return notFound();

  const signed = await supabase.storage
    .from(QUOTE_BUCKET)
    .createSignedUrl(file.storage_path, 60, { download: file.file_name });
  if (signed.error) return notFound();

  return new Response(null, {
    status: 302,
    headers: { Location: signed.data.signedUrl, "Cache-Control": "private, no-store" },
  });
}

function notFound() {
  return new Response("File not found.", { status: 404, headers: { "Cache-Control": "no-store" } });
}
