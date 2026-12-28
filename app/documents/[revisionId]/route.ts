import type { NextRequest } from "next/server";
import { getCurrentOrganisation } from "@/lib/current-organisation";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";

const BUCKET = "tender-documents";
const LINK_LIFETIME_SECONDS = 60; // the signed link stops working after this

// GET /documents/<revisionId>            -> open the file in the browser tab ("View")
// GET /documents/<revisionId>?download=1 -> save the file ("Download")
//
// The browser never gets a permanent file address. Each click comes here, we check the
// visitor may see this revision, and we redirect them to a link that expires in a minute.
export async function GET(request: NextRequest, ctx: RouteContext<"/documents/[revisionId]">) {
  const { revisionId } = await ctx.params;

  // Not signed in? This sends them to /login. Head contractors and subcontractors both use
  // this route; which files each may have is decided by the database below.
  await getCurrentOrganisation();

  // Anything that is not an id gets the same answer as a missing document.
  if (!isUuid(revisionId)) return notFound();

  const supabase = await createClient();

  // Runs with the visitor's own login, so row level security decides: a revision of a
  // draft tender simply is not found.
  const { data: revision, error } = await supabase
    .from("document_revisions")
    .select("storage_path, file_name")
    .eq("id", revisionId)
    .maybeSingle();

  if (error) return new Response("Could not load the document.", { status: 500 });
  if (!revision) return notFound();

  const asDownload = request.nextUrl.searchParams.get("download") === "1";

  // Storage checks its own policy too: the file must belong to a revision this visitor can see.
  const { data: signed, error: signError } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(
      revision.storage_path,
      LINK_LIFETIME_SECONDS,
      // Passing a file name makes the browser save the file under that name.
      asDownload ? { download: revision.file_name } : undefined,
    );

  if (signError || !signed) return notFound();

  return new Response(null, {
    status: 302,
    headers: {
      Location: signed.signedUrl,
      // This answer is personal and short-lived: never let anything keep a copy.
      "Cache-Control": "private, no-store",
    },
  });
}

function notFound() {
  return new Response("Document not found.", { status: 404, headers: { "Cache-Control": "no-store" } });
}
