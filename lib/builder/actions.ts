"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import {
  addendumFields,
  companyFields,
  contactFields,
  dateTime,
  FormError,
  id,
  optionalAmount,
  optionalPercent,
  requiredText,
  optionalText,
  optionalDollars,
  packageFields,
  projectFields,
  proposalFields,
  wordingFields,
} from "@/lib/builder/form";
import { removeFiles } from "@/lib/builder/files";
import { getCurrentHeadContractor } from "@/lib/current-organisation";
import { sendNotificationEmails } from "@/lib/notifications/email";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";

// The version of the record the form was showing (its updated_at), passed on untouched.
function seen(formData: FormData) {
  return formData.get("updatedAt") || null;
}

// These actions check the input's shape. WHO may do what, and the business rules, are
// enforced by the database functions they call.

type DatabaseError = { code?: string; message: string };

// Runs one database function and turns expected failures into a message for the form.
// makeArgs is a function so that a FormError thrown while reading the form is caught here.
async function call(
  name: string,
  makeArgs: () => Record<string, unknown>,
): Promise<{ error: string } | { error: null; data: unknown }> {
  await getCurrentHeadContractor(); // anyone else is sent away
  let args: Record<string, unknown>;
  try {
    args = makeArgs();
  } catch (error) {
    if (error instanceof FormError) return { error: error.message };
    throw error;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (error) return { error: message(error) };

  // The dashboard and tender pages must be rebuilt with the new data.
  revalidatePath("/builder", "layout");
  return { error: null, data };
}

function message(error: DatabaseError): string {
  if (error.code === "P0001") return error.message; // raised by our own functions
  if (error.code === "23514") return "One of the values is not allowed. Check the form.";
  throw new Error(`Tender action failed: ${error.message}`);
}

export async function createTender(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const result = await call("create_tender", () => {
    const tender = {
      p_opens: dateTime(formData, "opens", "opening time"),
      p_closes: dateTime(formData, "closes", "closing time"),
      p_budget: optionalDollars(formData, "budget", "budget"),
    };
    // "new" = make the project too; the database saves both or neither.
    return formData.get("projectId") === "new"
      ? { ...tender, ...projectFields(formData) }
      : { ...tender, p_project_id: id(formData, "projectId") };
  });
  if (result.error !== null) return { error: result.error };

  redirect(`/builder/tenders/${result.data}`);
}

export async function updateTender(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("update_draft_tender", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_opens: dateTime(formData, "opens", "opening time"),
    p_closes: dateTime(formData, "closes", "closing time"),
    p_budget: optionalDollars(formData, "budget", "budget"),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

export async function updateProject(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("update_project", () => ({
    p_project_id: id(formData, "projectId"),
    ...projectFields(formData),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

// Add a package (no "packageId") or change one.
export async function savePackage(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_package", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_package_id: formData.has("packageId") ? id(formData, "packageId") : null,
    ...packageFields(formData),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

// The same, after publishing: only the wording.
export async function editPublishedPackage(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("edit_published_package", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_package_id: id(formData, "packageId"),
    ...wordingFields(formData),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

export async function updateBudget(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("set_tender_budget", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_budget: optionalDollars(formData, "budget", "budget"),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

export async function deletePackage(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("delete_package", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_package_id: id(formData, "packageId"),
  }));
  return { error };
}

export async function saveContact(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("set_tender_contact", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_seen_updated_at: seen(formData),
    ...contactFields(formData),
  }));
  return { error };
}

export async function publishTender(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("publish_tender", () => ({
    p_tender_id: id(formData, "tenderId"),
    // What the page was showing, so nothing unseen gets published.
    p_seen_tender: formData.get("tenderVersion"),
    p_seen_project: formData.get("projectVersion"),
    p_seen_packages: formData.getAll("packageVersion"),
  }));
  return { error };
}

export async function closeTender(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("close_tender", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

export async function extendTender(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("extend_tender", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_closes: dateTime(formData, "closes", "closing time"),
    // One field per package, named "due-<package id>": turned into { id: time }.
    p_dues: Object.fromEntries(
      [...formData.keys()]
        .filter((key) => key.startsWith("due-"))
        .map((key) => [key.slice("due-".length), dateTime(formData, key, "quote due times")]),
    ),
    p_seen_tender: formData.get("tenderVersion"),
    p_seen_packages: formData.getAll("packageVersion"),
  }));
  return { error };
}

export async function cancelTender(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("cancel_tender", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

export async function inviteToPackage(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const companies = formData.getAll("organisationId").filter(isUuid);
  if (companies.length === 0) return { error: "Tick at least one company." };
  const { error } = await call("invite_to_package", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_package_id: id(formData, "packageId"),
    p_organisation_ids: companies,
  }));
  if (!error) after(sendNotificationEmails);
  return { error };
}

export async function cancelInvitation(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("cancel_invitation", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_package_id: id(formData, "packageId"),
    p_organisation_id: id(formData, "organisationId"),
  }));
  return { error };
}

export async function deleteTender(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const result = await call("delete_draft_tender", () => ({
    p_tender_id: id(formData, "tenderId"),
  }));
  if (result.error !== null) return { error: result.error };

  await removeFiles(result.data); // the database returns the tender's files
  redirect("/builder");
}

// Start a draft addendum (no "addendumId") or change it.
export async function saveAddendum(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_addendum", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_addendum_id: formData.has("addendumId") ? id(formData, "addendumId") : null,
    ...addendumFields(formData),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

export async function issueAddendum(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("issue_addendum", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_addendum_id: id(formData, "addendumId"),
    p_seen_updated_at: seen(formData),
  }));
  if (!error) after(sendNotificationEmails); // runs once the page has its answer
  return { error };
}

export async function discardAddendum(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const result = await call("discard_addendum", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_addendum_id: id(formData, "addendumId"),
  }));
  if (result.error !== null) return { error: result.error };
  await removeFiles(result.data); // the database returns the draft's files
  return { error: null };
}

export async function removeAddendumFile(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const result = await call("remove_addendum_file", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_revision_id: id(formData, "revisionId"),
  }));
  if (result.error !== null) return { error: result.error };
  await removeFiles(result.data);
  return { error: null };
}

// The selection the page was showing, so a colleague's choice is not silently replaced.
function seenQuote(formData: FormData) {
  return formData.get("seenQuoteId") ? id(formData, "seenQuoteId") : null;
}

export async function selectQuote(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("select_quote", () => ({
    p_trade_package_id: id(formData, "packageId"),
    p_quote_id: id(formData, "quoteId"),
    p_amount: optionalAmount(formData, "amount"),
    p_reason: optionalText(formData, "reason").slice(0, 500),
    p_seen_quote_id: seenQuote(formData),
  }));
  return { error };
}

export async function clearSelection(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("clear_selection", () => ({
    p_trade_package_id: id(formData, "packageId"),
    p_seen_quote_id: seenQuote(formData),
  }));
  return { error };
}

export async function saveBid(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_bid", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_margin_percent: optionalPercent(formData, "margin"),
    p_inclusions: optionalText(formData, "inclusions"),
    p_exclusions: optionalText(formData, "exclusions"),
    p_notes: optionalText(formData, "notes"),
    p_seen_saved_at: formData.get("savedAt") || null,
  }));
  return { error };
}

// Add a cost (no "costId") or change one.
export async function saveOtherCost(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_other_cost", () => {
    const amount = optionalAmount(formData, "amount");
    if (amount === null) throw new FormError("Enter the amount.");
    return {
      p_tender_id: id(formData, "tenderId"),
      p_description: requiredText(formData, "description", "cost", 200),
      p_amount: amount,
      p_cost_id: formData.has("costId") ? id(formData, "costId") : null,
      p_seen_updated_at: seen(formData),
    };
  });
  return { error };
}

export async function deleteOtherCost(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("delete_other_cost", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_cost_id: id(formData, "costId"),
  }));
  return { error };
}

export async function saveCompanyProfile(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_company_profile", () => ({
    ...companyFields(formData),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

// Add a key person (no "personId") or change one.
export async function saveKeyPerson(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_key_person", () => ({
    p_name: requiredText(formData, "name", "name", 200),
    p_position: requiredText(formData, "position", "position", 100),
    p_qualifications: optionalText(formData, "qualifications"),
    p_experience: optionalText(formData, "experience"),
    p_person_id: formData.has("personId") ? id(formData, "personId") : null,
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

export async function deleteKeyPerson(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("delete_key_person", () => ({
    p_person_id: id(formData, "personId"),
  }));
  return { error };
}

// Add a past project (no "projectId") or change one.
export async function savePastProject(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_past_project", () => {
    const year = optionalText(formData, "yearCompleted");
    if (year && !/^(19|20)\d\d$/.test(year)) throw new FormError("Enter the year as four digits, like 2025.");
    return {
      p_name: requiredText(formData, "name", "name", 200),
      p_client: optionalText(formData, "client"),
      p_location: optionalText(formData, "location"),
      p_value: optionalDollars(formData, "value", "value"),
      p_year_completed: year ? Number(year) : null,
      p_description: optionalText(formData, "description"),
      p_project_id: formData.has("projectId") ? id(formData, "projectId") : null,
      p_seen_updated_at: seen(formData),
    };
  });
  return { error };
}

export async function deletePastProject(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("delete_past_project", () => ({
    p_project_id: id(formData, "projectId"),
  }));
  return { error };
}

// The "intent" button says whether to keep the picked colour or go back to the default.
export async function saveBrandColour(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_brand_colour", () => {
    if (formData.get("intent") === "default") return { p_colour: "" };
    const colour = optionalText(formData, "colour");
    if (!/^#[0-9a-fA-F]{6}$/.test(colour)) throw new FormError("Choose a colour.");
    return { p_colour: colour };
  });
  return { error };
}

export async function saveProposal(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("save_proposal", () => ({
    p_tender_id: id(formData, "tenderId"),
    ...proposalFields(formData),
    p_seen_updated_at: seen(formData),
  }));
  return { error };
}

// Record won or lost, change it, or remove it (an empty "result").
export async function setTenderResult(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("set_tender_result", () => ({
    p_tender_id: id(formData, "tenderId"),
    p_result: formData.get("result") || null,
    p_seen: formData.get("seen") || null,
  }));
  return { error };
}

export async function awardPackage(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("award_package", () => ({
    p_trade_package_id: id(formData, "packageId"),
    p_quote_id: id(formData, "quoteId"),
    p_amount: optionalAmount(formData, "amount"),
    p_reason: optionalText(formData, "reason").slice(0, 500),
  }));
  if (!error) after(sendNotificationEmails); // runs once the page has its answer
  return { error };
}

export async function withdrawAward(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("withdraw_award", () => ({
    p_award_id: id(formData, "awardId"),
  }));
  if (!error) after(sendNotificationEmails); // runs once the page has its answer
  return { error };
}

export async function notifyUnsuccessful(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("notify_tender_unsuccessful", () => ({
    p_tender_id: id(formData, "tenderId"),
  }));
  if (!error) after(sendNotificationEmails); // runs once the page has its answer
  return { error };
}

// Our rating and review of one awarded package. An empty "rating" deletes them.
export async function setAwardReview(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("set_award_review", () => ({
    p_award_id: id(formData, "awardId"),
    // The database checks the range; "|| null" turns a missing value into "none".
    p_rating: formData.get("delete") ? null : Number(formData.get("rating")) || null,
    p_comment: optionalText(formData, "comment"),
    p_seen_at: formData.get("seenAt") || null,
  }));
  return { error };
}

export async function addCompanyNote(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("add_company_note", () => ({
    p_company: id(formData, "organisationId"),
    p_body: optionalText(formData, "body"),
  }));
  return { error };
}

export async function deleteCompanyNote(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const { error } = await call("delete_company_note", () => ({
    p_note_id: id(formData, "noteId"),
  }));
  return { error };
}
