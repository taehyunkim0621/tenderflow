"use server";

import { after } from "next/server";
import { getCurrentSubcontractorId } from "@/lib/current-organisation";
import { sendNotificationEmails } from "@/lib/notifications/email";
import { removeQuoteFiles } from "@/lib/quotes/files";
import { createClient } from "@/lib/supabase/server";
import { refreshTrackingPages } from "@/lib/tracking/shared";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";

const MAX_NOTES_LENGTH = 2000; // same limit as the database
const MAX_AMOUNT_DIGITS = 12; // numeric(14,2): 12 digits before the decimal point

// "$485,000.50" -> "485000.50"; "" -> null; junk -> undefined (meaning "invalid").
// Kept as text, not a JavaScript number, so cents never suffer rounding.
function parseAmount(raw: FormDataEntryValue | null): string | null | undefined {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[\s$,]/g, "");
  if (cleaned === "") return null;
  const pattern = new RegExp(`^\\d{1,${MAX_AMOUNT_DIGITS}}(\\.\\d{1,2})?$`);
  return pattern.test(cleaned) ? cleaned : undefined;
}

// The quote functions in the database stop with a plain message
// (e.g. "This package is no longer open for responses."). P0001 is Postgres's
// code for "an exception raised by our own function": safe to show to the user.
function functionError(error: { code?: string; message: string }): ActionState {
  if (error.code === "P0001") return { error: error.message };
  throw new Error(`Quote action failed: ${error.message}`);
}

// Save the draft quote, and optionally submit it straight away.
// The form sends: "tradePackageId", "amount", "notes", "draftUpdatedAt" (which version of
// the draft it was showing, "" for none) and the clicked button's "intent" ("save" or "submit").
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

  const seen = formData.get("draftUpdatedAt");

  await getCurrentSubcontractorId(); // signed-out visitors are sent to /login
  const supabase = await createClient();

  // One database function does it all in a single transaction: checks the package and
  // stage, refuses if a colleague changed the draft, saves it, and submits if asked.
  const { error } = await supabase.rpc("save_quote", {
    p_trade_package_id: tradePackageId,
    p_amount: amount,
    p_notes: notes,
    p_submit: intent === "submit",
    p_seen_updated_at: typeof seen === "string" && seen !== "" ? seen : null,
  });
  if (error) return functionError(error);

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
  // Note the draft's files first: their records disappear with the draft.
  const files = await supabase
    .from("quote_attachments")
    .select("storage_path, quotes!inner ( trade_package_id, status )")
    .eq("quotes.trade_package_id", tradePackageId)
    .eq("quotes.status", "DRAFT");
  if (files.error) throw new Error(`Could not discard the draft: ${files.error.message}`);

  const { error } = await supabase
    .from("quotes")
    .delete()
    .eq("organisation_id", organisationId)
    .eq("trade_package_id", tradePackageId)
    .eq("status", "DRAFT");
  if (error) throw new Error(`Could not discard the draft: ${error.message}`);
  await removeQuoteFiles(files.data.map((file) => file.storage_path));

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

  await getCurrentSubcontractorId(); // subcontractors only
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_quote", { p_quote_id: quoteId });
  if (error) return functionError(error);

  refreshTrackingPages();
  return { error: null };
}

// "My price still stands". The form sends the quote and the addenda the page was showing.
export async function confirmQuote(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const quoteId = formData.get("quoteId");
  if (!isUuid(quoteId)) throw new Error("Invalid quote id.");

  await getCurrentSubcontractorId();
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_quote", {
    p_quote_id: quoteId,
    p_addendum_ids: formData.getAll("addendumId").filter(isUuid),
  });
  if (error) return functionError(error);

  refreshTrackingPages();
  return { error: null };
}

// Accept or decline an award. The form sends: "awardId" and "answer" ("accept" or "decline").
export async function respondToAward(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const awardId = formData.get("awardId");
  const answer = formData.get("answer");
  if (!isUuid(awardId)) throw new Error("Invalid award id.");
  if (answer !== "accept" && answer !== "decline") return { error: "Choose accept or decline." };

  await getCurrentSubcontractorId(); // signed-out visitors are sent to /login
  const supabase = await createClient();
  const { error } = await supabase.rpc("respond_to_award", {
    p_award_id: awardId,
    p_accept: answer === "accept",
  });
  if (error) return functionError(error);
  after(sendNotificationEmails);

  refreshTrackingPages();
  return { error: null };
}
