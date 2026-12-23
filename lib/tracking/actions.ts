"use server";

import { getCurrentSubcontractorId } from "@/lib/current-subcontractor";
import { createClient } from "@/lib/supabase/server";
import { closedReason, NO_LONGER_OPEN, refreshTrackingPages } from "@/lib/tracking/shared";
import { statusBefore } from "@/lib/tracking/steps";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";
import { NOT_QUOTING_REASONS, type NotQuotingReason } from "@/types/package-tracking";

const MOVED_ON =
  "This package has moved on since the page loaded. Reload to see where it is now.";

// Show interest in one trade package, or take that back.
// The form sends: "tradePackageId" and "interested" ("true" or "false").
export async function setPackageInterest(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tradePackageId = formData.get("tradePackageId");
  const interested = formData.get("interested") === "true";

  if (!isUuid(tradePackageId)) throw new Error("Invalid trade package id.");

  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  const closed = await closedReason(supabase, tradePackageId);
  if (closed) return { error: closed };

  if (interested) {
    const { error } = await supabase.from("package_trackings").insert({
      organisation_id: organisationId,
      trade_package_id: tradePackageId,
      status: "INTERESTED",
    });

    // 42501 = the database refused it: the package closed a moment ago.
    if (error?.code === "42501") return { error: NO_LONGER_OPEN };

    // 23505 = already tracked (double click, or already further along). Leave it alone.
    if (error && error.code !== "23505") {
      throw new Error(`Could not record your interest: ${error.message}`);
    }
  } else {
    // Only "Interested" can be taken back this way. Without the status filter, a
    // forged request could delete a Quoting or Quoted row.
    const { error } = await supabase
      .from("package_trackings")
      .delete()
      .eq("organisation_id", organisationId)
      .eq("trade_package_id", tradePackageId)
      .eq("status", "INTERESTED");

    // 23503 = foreign key violation: quotes (even a draft or a withdrawn one) still point at
    // this tracking row, and the database keeps quote history. The page hides the button in
    // that case; this covers a stale page.
    if (error?.code === "23503") {
      return {
        error: "This package has quote history, so interest can't be removed. Use Not quoting instead.",
      };
    }
    if (error) throw new Error(`Could not remove your interest: ${error.message}`);
  }

  refreshTrackingPages();
  return { error: null };
}

// Move a package from Interested to Quoting.
// (Quoting -> Quoted is NOT done here: it happens when a quote is submitted, by the
// submit_quote database function, so "Quoted" always means a submitted quote exists.)
// The form sends: "tradePackageId" and "to" (must be "QUOTING").
export async function advancePackage(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tradePackageId = formData.get("tradePackageId");
  const to = formData.get("to");

  if (!isUuid(tradePackageId)) throw new Error("Invalid trade package id.");

  // Which status must the package be in right now for this step? An unknown
  // target (or a jump like "QUOTED" from Interested) has no valid answer here.
  const from = statusBefore(to);
  if (!from || to !== "QUOTING") throw new Error("Invalid step.");

  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  const closed = await closedReason(supabase, tradePackageId);
  if (closed) return { error: closed };

  // "Update where status is still `from`": if the row is somewhere else (a stale page,
  // another colleague already moved it, or a forged request) zero rows match.
  const { data, error } = await supabase
    .from("package_trackings")
    .update({ status: to })
    .eq("organisation_id", organisationId)
    .eq("trade_package_id", tradePackageId)
    .eq("status", from)
    .select("id");

  if (error) throw new Error(`Could not update the package: ${error.message}`);
  if (!data || data.length === 0) {
    return { error: MOVED_ON };
  }

  refreshTrackingPages();
  return { error: null };
}

// Say "Not quoting", with an optional reason. Two situations:
//   - no response yet: only an invited organisation may decline (a new row is created)
//   - already Interested: the row is changed to Not quoting (an exit that also works when
//     the package has quote history, which a row delete could not)
// The form sends: "tradePackageId" and "reason" (a NOT_QUOTING_REASONS value, or "" for none).
export async function declinePackage(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tradePackageId = formData.get("tradePackageId");
  const rawReason = formData.get("reason");

  if (!isUuid(tradePackageId)) throw new Error("Invalid trade package id.");

  // "" means no reason given. Anything else must be one of the allowed values.
  let reason: NotQuotingReason | null = null;
  if (typeof rawReason === "string" && rawReason !== "") {
    const match = NOT_QUOTING_REASONS.find((r) => r === rawReason);
    if (!match) throw new Error("Invalid reason.");
    reason = match;
  }

  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  const closed = await closedReason(supabase, tradePackageId);
  if (closed) return { error: closed };

  // Where is the organisation with this package right now?
  const { data: tracking, error: trackingError } = await supabase
    .from("package_trackings")
    .select("status")
    .eq("organisation_id", organisationId)
    .eq("trade_package_id", tradePackageId)
    .maybeSingle();
  if (trackingError) throw new Error(`Could not load your tracking: ${trackingError.message}`);

  if (tracking) {
    // Only an Interested package can become Not quoting. "Update where status is still
    // INTERESTED" also catches a stale page.
    if (tracking.status !== "INTERESTED") return { error: MOVED_ON };

    const { data, error } = await supabase
      .from("package_trackings")
      .update({ status: "NOT_QUOTING", not_quoting_reason: reason })
      .eq("organisation_id", organisationId)
      .eq("trade_package_id", tradePackageId)
      .eq("status", "INTERESTED")
      .select("id");
    if (error) throw new Error(`Could not record your response: ${error.message}`);
    if (!data || data.length === 0) return { error: MOVED_ON };
  } else {
    // Only an invited organisation answers an invitation. (The invitation row is only
    // read here, never changed: it stays as the record that we were asked.)
    const { data: invitation, error: inviteError } = await supabase
      .from("package_invitations")
      .select("id")
      .eq("organisation_id", organisationId)
      .eq("trade_package_id", tradePackageId)
      .maybeSingle();

    if (inviteError) throw new Error(`Could not check your invitation: ${inviteError.message}`);
    if (!invitation) return { error: "You have not been invited to this package." };

    const { error } = await supabase.from("package_trackings").insert({
      organisation_id: organisationId,
      trade_package_id: tradePackageId,
      status: "NOT_QUOTING",
      not_quoting_reason: reason,
    });

    if (error?.code === "42501") return { error: NO_LONGER_OPEN };

    // 23505 = a response already exists (double click). Don't overwrite it.
    if (error && error.code !== "23505") {
      throw new Error(`Could not record your response: ${error.message}`);
    }
  }

  refreshTrackingPages();
  return { error: null };
}

// "Change my mind" after Not quoting. Where it goes depends on quote history:
//   - no quotes ever: back to having no response, so Interested and Not quoting are offered
//     again (the tracking row is deleted)
//   - any quote exists (draft, submitted or withdrawn): back to Interested. The database keeps
//     quote history, so the row cannot be deleted; it is changed instead.
// The form sends: "tradePackageId".
export async function reconsiderNotQuoting(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tradePackageId = formData.get("tradePackageId");
  if (!isUuid(tradePackageId)) throw new Error("Invalid trade package id.");

  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  const closed = await closedReason(supabase, tradePackageId);
  if (closed) return { error: closed };

  const { data: anyQuote, error: quoteError } = await supabase
    .from("quotes")
    .select("id")
    .eq("organisation_id", organisationId)
    .eq("trade_package_id", tradePackageId)
    .limit(1)
    .maybeSingle();
  if (quoteError) throw new Error(`Could not check your quotes: ${quoteError.message}`);

  // Both versions only touch a Not quoting row: a forged request must not be able to
  // delete or change any other.
  const base = supabase
    .from("package_trackings");
  const { data, error } = anyQuote
    ? await base
        // The reason only makes sense for Not quoting, so it is cleared in the same update.
        .update({ status: "INTERESTED", not_quoting_reason: null })
        .eq("organisation_id", organisationId)
        .eq("trade_package_id", tradePackageId)
        .eq("status", "NOT_QUOTING")
        .select("id")
    : await base
        .delete()
        .eq("organisation_id", organisationId)
        .eq("trade_package_id", tradePackageId)
        .eq("status", "NOT_QUOTING")
        .select("id");

  if (error) throw new Error(`Could not change your response: ${error.message}`);
  if (!data || data.length === 0) return { error: MOVED_ON };

  refreshTrackingPages();
  return { error: null };
}

// "Stop quoting": Quoting goes back to Interested. A draft quote is kept and is there again
// if quoting restarts. (If a quote was submitted the package is Quoted, not Quoting: withdraw
// those first.) The form sends: "tradePackageId".
export async function stopQuoting(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tradePackageId = formData.get("tradePackageId");
  if (!isUuid(tradePackageId)) throw new Error("Invalid trade package id.");

  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  const closed = await closedReason(supabase, tradePackageId);
  if (closed) return { error: closed };

  const { data, error } = await supabase
    .from("package_trackings")
    .update({ status: "INTERESTED" })
    .eq("organisation_id", organisationId)
    .eq("trade_package_id", tradePackageId)
    .eq("status", "QUOTING")
    .select("id");

  if (error) throw new Error(`Could not update the package: ${error.message}`);
  if (!data || data.length === 0) return { error: MOVED_ON };

  refreshTrackingPages();
  return { error: null };
}
