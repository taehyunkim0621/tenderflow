"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentOrganisation, homePathFor } from "@/lib/current-organisation";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/uuid";
import type { ActionState } from "@/types/action-state";
import type { InviteFormState } from "@/types/team";

// These actions only check the input. WHO may invite or remove (an admin, and only in
// their own company) is checked by the database functions they call.

// P0001 = a message raised by our own database function, safe to show.
function functionError(error: { code?: string; message: string }): string {
  if (error.code === "P0001") return error.message;
  throw new Error(`Team action failed: ${error.message}`);
}

export async function createInvitation(
  _previousState: InviteFormState,
  formData: FormData,
): Promise<InviteFormState> {
  const value = formData.get("email");
  const email = typeof value === "string" ? value.trim() : "";

  await getCurrentOrganisation(); // signed-out visitors are sent to /login
  const supabase = await createClient();
  const { data: token, error } = await supabase.rpc("create_organisation_invitation", {
    p_email: email,
  });
  if (error) return { error: functionError(error), email, invitePath: null };

  revalidatePath("/team");
  return { error: null, email, invitePath: `/signup?invite=${token}` };
}

// For a signed-in person with no company. Deliberately does not call
// getCurrentOrganisation(), which would send them away for having no company.
export async function joinCompany(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const token = formData.get("inviteToken");
  if (typeof token !== "string" || token === "") throw new Error("Missing invite.");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) redirect("/login");

  const { error } = await supabase.rpc("accept_organisation_invitation", { p_token: token });
  if (error) return { error: functionError(error) };

  redirect(homePathFor((await getCurrentOrganisation()).type));
}

// Also for a person with no company: start a new one, with them as its admin.
export async function createCompany(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const name = formData.get("companyName");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) redirect("/login");

  const { error } = await supabase.rpc("create_own_organisation", {
    p_name: typeof name === "string" ? name : "",
  });
  if (error) return { error: functionError(error) };

  redirect("/tenders");
}

export async function revokeInvitation(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = formData.get("invitationId");
  if (!isUuid(id)) throw new Error("Invalid invitation id.");

  await getCurrentOrganisation();
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_organisation_invitation", { p_invitation_id: id });
  if (error) return { error: functionError(error) };

  revalidatePath("/team");
  return { error: null };
}

export async function removeMember(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const userId = formData.get("userId");
  if (!isUuid(userId)) throw new Error("Invalid user id.");

  await getCurrentOrganisation();
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_team_member", { p_user_id: userId });
  if (error) return { error: functionError(error) };

  revalidatePath("/team");
  return { error: null };
}
