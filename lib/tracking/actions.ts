"use server";

import { revalidatePath } from "next/cache";
import { getCurrentSubcontractorId } from "@/lib/current-subcontractor";
import { createClient } from "@/lib/supabase/server";
import { canRespondToPackage } from "@/lib/tenders";
import { isUuid } from "@/lib/uuid";
import { NOT_QUOTING_REASONS, type NotQuotingReason } from "@/types/package-tracking";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Stops with an error unless the package exists and is still taking responses.
// The database only checks that the package exists; this is the business rule.
async function assertPackageOpen(supabase: Supabase, tradePackageId: string) {
  const { data: pkg, error } = await supabase
    .from("trade_packages")
    .select("id, quote_due_at, tenders ( status, closes_at )")
    .eq("id", tradePackageId)
    .maybeSingle();

  if (error) throw new Error(`Could not load the package: ${error.message}`);
  if (!pkg) throw new Error("Trade package not found.");

  // A linked row can come back as an object or a one-item list.
  const tender = Array.isArray(pkg.tenders) ? pkg.tenders[0] : pkg.tenders;
  const open =
    tender &&
    canRespondToPackage(
      { status: tender.status, closesAt: tender.closes_at },
      { quoteDueAt: pkg.quote_due_at },
    );
  if (!open) throw new Error("This package is no longer open for responses.");
}

function refreshPages() {
  revalidatePath("/tenders/[tenderId]", "page");
  revalidatePath("/my-tenders");
}

// Show interest in one trade package, or take that back.
// The form sends: "tradePackageId" and "interested" ("true" or "false").
export async function setPackageInterest(formData: FormData): Promise<void> {
  const tradePackageId = formData.get("tradePackageId");
  const interested = formData.get("interested") === "true";

  if (!isUuid(tradePackageId)) throw new Error("Invalid trade package id.");

  const organisationId = await getCurrentSubcontractorId();
  const supabase = await createClient();

  if (interested) {
    await assertPackageOpen(supabase, tradePackageId);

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

  refreshPages();
}

// Answer an invitation with "Not quoting", with an optional reason.
// The form sends: "tradePackageId" and "reason" (a NOT_QUOTING_REASONS value, or "" for none).
export async function declinePackage(formData: FormData): Promise<void> {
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
  if (!invitation) throw new Error("You have not been invited to this package.");

  await assertPackageOpen(supabase, tradePackageId);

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

  refreshPages();
}
