"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSubcontractorId } from "@/lib/current-subcontractor";
import { createClient } from "@/lib/supabase/server";

// A tender id is a UUID like "30000000-0000-4000-8000-000000000001".
// Checking the shape first means junk never reaches the database.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Save a tender to the watchlist, or remove it.
// The form sends two hidden fields: "tenderId" and "save" ("true" or "false").
export async function setTenderSaved(formData: FormData): Promise<void> {
  const tenderId = formData.get("tenderId");
  const save = formData.get("save") === "true";

  // Form data comes from the browser, so treat it as untrusted.
  if (typeof tenderId !== "string" || !UUID_PATTERN.test(tenderId)) {
    throw new Error("Invalid tender id.");
  }

  // Which company is acting? From the login session, never from the form.
  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  if (save) {
    const { error } = await supabase
      .from("watchlist_items")
      .insert({ organisation_id: organisationId, tender_id: tenderId });

    // 23505 = "unique violation": it is already saved (e.g. a double click).
    // The end result is what the user wanted, so that is not an error.
    if (error && error.code !== "23505") {
      throw new Error(`Could not save the tender: ${error.message}`);
    }
  } else {
    const { error } = await supabase
      .from("watchlist_items")
      .delete()
      .eq("organisation_id", organisationId)
      .eq("tender_id", tenderId);

    if (error) throw new Error(`Could not remove the tender: ${error.message}`);
  }

  // Tell Next.js these pages show saved state, so they must be rebuilt.
  revalidatePath("/tenders/[tenderId]", "page");
  revalidatePath("/tenders");
  revalidatePath("/my-tenders");
}
