"use server";

import { getCurrentSubcontractorId } from "@/lib/current-subcontractor";
import { createClient } from "@/lib/supabase/server";
import { closedReason, NO_LONGER_OPEN, refreshTrackingPages } from "@/lib/tracking/shared";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";

const MAX_NOTES_LENGTH = 2000; // same limit as the database
const MAX_AMOUNT_DIGITS = 12; // numeric(14,2): 12 digits before the decimal point

type Supabase = Awaited<ReturnType<typeof createClient>>;

// "$485,000.50" -> "485000.50"; "" -> null; junk -> undefined (meaning "invalid").
// Kept as text, not a JavaScript number, so cents never suffer rounding.
function parseAmount(raw: FormDataEntryValue | null): string | null | undefined {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[\s$,]/g, "");
  if (cleaned === "") return null;
  const pattern = new RegExp(`^\\d{1,${MAX_AMOUNT_DIGITS}}(\\.\\d{1,2})?$`);
  return pattern.test(cleaned) ? cleaned : undefined;
}

// The functions submit_quote / withdraw_quote stop with a plain message
// (e.g. "This package is no longer open for responses."). P0001 is Postgres's
// code for "an exception raised by our own function": safe to show to the user.
function functionError(error: { code?: string; message: string }): ActionState {
  if (error.code === "P0001") return { error: error.message };
  throw new Error(`Quote action failed: ${error.message}`);
}

// Save the draft quote, and optionally submit it straight away.
// The form sends: "tradePackageId", "amount", "notes", and the clicked button's "intent"
// ("save" or "submit").
export async function saveQuote(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tradePackageId = formData.get("tradePackageId");
  const intent = formData.get("intent");

  if (!isUuid(tradePackageId)) throw new Error("Invalid trade package id.");
  if (intent !== "save" && intent !== "submit") throw new Error("Invalid intent.");

  // Problems the user can fix come back as messages.
  const amount = parseAmount(formData.get("amount"));
  if (amount === undefined) {
    return { error: "Enter the amount as a number, like 485000 or 485000.50." };
  }
  const rawNotes = formData.get("notes");
  const notes = typeof rawNotes === "string" && rawNotes.trim() !== "" ? rawNotes.trim() : null;
  if (notes && notes.length > MAX_NOTES_LENGTH) {
    return { error: `Notes must be ${MAX_NOTES_LENGTH} characters or fewer.` };
  }

  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  const closed = await closedReason(supabase, tradePackageId);
  if (closed) return { error: closed };

  const stageError = await quotingStageError(supabase, organisationId, tradePackageId);
  if (stageError) return { error: stageError };

  // There is at most ONE draft per package (the database guarantees it), so:
  // edit it if it exists, otherwise create it.
  const { data: draft, error: draftError } = await supabase
    .from("quotes")
    .select("id")
    .eq("organisation_id", organisationId)
    .eq("trade_package_id", tradePackageId)
    .eq("status", "DRAFT")
    .maybeSingle();
  if (draftError) throw new Error(`Could not load your draft: ${draftError.message}`);

  let quoteId: string;
  if (draft) {
    const { error } = await supabase
      .from("quotes")
      .update({ amount, notes })
      .eq("id", draft.id)
      .eq("status", "DRAFT");
    if (error) return writeError(error);
    quoteId = draft.id;
  } else {
    const { data, error } = await supabase
      .from("quotes")
      .insert({
        organisation_id: organisationId,
        trade_package_id: tradePackageId,
        amount,
        notes,
      })
      .select("id")
      .single();
    if (error) return writeError(error);
    quoteId = data.id;
  }

  if (intent === "submit") {
    // One database function: marks the quote SUBMITTED and moves the package to
    // QUOTED (if it was Quoting), in a single transaction.
    const { error } = await supabase.rpc("submit_quote", { p_quote_id: quoteId });
    if (error) return functionError(error);
  }

  refreshTrackingPages();
  return { error: null };
}

// Throw away the draft. The form sends: "tradePackageId".
export async function discardDraft(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tradePackageId = formData.get("tradePackageId");
  if (!isUuid(tradePackageId)) throw new Error("Invalid trade package id.");

  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  // Only drafts: the database policy refuses to delete anything submitted.
  const { error } = await supabase
    .from("quotes")
    .delete()
    .eq("organisation_id", organisationId)
    .eq("trade_package_id", tradePackageId)
    .eq("status", "DRAFT");
  if (error) throw new Error(`Could not discard the draft: ${error.message}`);

  refreshTrackingPages();
  return { error: null };
}

// Withdraw a submitted quote. The form sends: "quoteId".
// If it was the last submitted quote, the database function also moves the package
// back from Quoted to Quoting.
export async function withdrawQuote(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const quoteId = formData.get("quoteId");
  if (!isUuid(quoteId)) throw new Error("Invalid quote id.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_quote", { p_quote_id: quoteId });
  if (error) return functionError(error);

  refreshTrackingPages();
  return { error: null };
}

// You can only prepare quotes once you have started quoting (or already quoted once).
async function quotingStageError(
  supabase: Supabase,
  organisationId: string,
  tradePackageId: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("package_trackings")
    .select("status")
    .eq("organisation_id", organisationId)
    .eq("trade_package_id", tradePackageId)
    .maybeSingle();
  if (error) throw new Error(`Could not load your tracking: ${error.message}`);

  if (data?.status === "QUOTING" || data?.status === "QUOTED") return null;
  return "Start quoting this package before preparing a quote.";
}

// 23505 = unique violation (a second draft sneaked in); 42501 = row level security said no
// (e.g. the package closed a moment ago). Anything else is unexpected.
function writeError(error: { code?: string; message: string }): ActionState {
  if (error.code === "23505") {
    return { error: "A draft already exists for this package. Reload the page." };
  }
  if (error.code === "42501") return { error: NO_LONGER_OPEN };
  throw new Error(`Could not save the quote: ${error.message}`);
}
