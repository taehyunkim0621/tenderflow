"use server";

import { getCurrentSubcontractorId } from "@/lib/current-subcontractor";
import { createClient } from "@/lib/supabase/server";
import { closedReason, refreshTrackingPages } from "@/lib/tracking/shared";
import { statusBefore } from "@/lib/tracking/steps";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";
import { NOT_QUOTING_REASONS, type NotQuotingReason } from "@/types/package-tracking";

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

  if (interested) {
    const closed = await closedReason(supabase, tradePackageId);
    if (closed) return { error: closed };

    const { error } = await supabase.from("package_trackings").insert({
      organisation_id: organisationId,
      trade_package_id: tradePackageId,
      status: "INTERESTED",
    });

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
    return { error: "This package has moved on since the page loaded. Reload to see where it is now." };
  }

  refreshTrackingPages();
  return { error: null };
}

// Answer an invitation with "Not quoting", with an optional reason.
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

  const closed = await closedReason(supabase, tradePackageId);
  if (closed) return { error: closed };

  const { error } = await supabase.from("package_trackings").insert({
    organisation_id: organisationId,
    trade_package_id: tradePackageId,
    status: "NOT_QUOTING",
    not_quoting_reason: reason,
  });

  // 23505 = a response already exists. Don't overwrite it.
  if (error && error.code !== "23505") {
    throw new Error(`Could not record your response: ${error.message}`);
  }

  refreshTrackingPages();
  return { error: null };
}
