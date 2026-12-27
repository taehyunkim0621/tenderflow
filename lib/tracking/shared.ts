import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { canRespondToPackage } from "@/lib/tenders";

// Helpers shared by the tracking and quote Server Actions.
// They live here, not in an actions file: every function exported from a "use server"
// file can be called from the browser, and these are not meant to be.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const NO_LONGER_OPEN = "This package is no longer open for responses.";

// Returns a message for the user if the package can't take responses, else null.
// The database only checks that the package exists; this is the business rule.
export async function closedReason(
  supabase: Supabase,
  tradePackageId: string,
): Promise<string | null> {
  const { data: pkg, error } = await supabase
    .from("trade_packages")
    .select("id, quote_due_at, tenders ( status, opens_at, closes_at )")
    .eq("id", tradePackageId)
    .maybeSingle();

  if (error) throw new Error(`Could not load the package: ${error.message}`);
  if (!pkg) return "Trade package not found.";

  // A linked row can come back as an object or a one-item list.
  const tender = Array.isArray(pkg.tenders) ? pkg.tenders[0] : pkg.tenders;
  const open =
    tender &&
    canRespondToPackage(
      { status: tender.status, opensAt: tender.opens_at, closesAt: tender.closes_at },
      { quoteDueAt: pkg.quote_due_at },
    );
  return open ? null : NO_LONGER_OPEN;
}

// Tell Next.js the pages that show tracking and quotes must be rebuilt.
export function refreshTrackingPages() {
  revalidatePath("/tenders/[tenderId]", "page");
  revalidatePath("/my-tenders");
}
