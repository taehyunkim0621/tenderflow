"use server";

import { revalidatePath } from "next/cache";
import { FormError, optionalText } from "@/lib/builder/form";
import { getCurrentSubcontractorId } from "@/lib/current-organisation";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/types/action-state";
import { AUSTRALIAN_STATES } from "@/types/project";
import { TRADES } from "@/types/trade-package";

export async function saveProfile(_previous: ActionState, formData: FormData): Promise<ActionState> {
  await getCurrentSubcontractorId(); // anyone else is sent away

  let args: Record<string, unknown>;
  try {
    args = profileFields(formData);
  } catch (error) {
    if (error instanceof FormError) return { error: error.message };
    throw error;
  }

  // Who may save (an admin) and for which company is decided by the database.
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_subcontractor_profile", args);
  if (error) {
    if (error.code === "P0001") return { error: error.message };
    throw new Error(`Could not save the profile: ${error.message}`);
  }
  revalidatePath("/company");
  return { error: null };
}

function profileFields(formData: FormData) {
  const email = optionalText(formData, "email");
  if (email && !/^[^@\s?&]+@[^@\s?&]+$/.test(email)) throw new FormError("Enter a valid email address.");
  const phone = optionalText(formData, "phone");
  if (phone && !/^\+?[0-9 ()-]{6,30}$/.test(phone)) {
    throw new FormError("Enter the phone number using digits, spaces, brackets or dashes.");
  }
  const description = optionalText(formData, "description");
  if (description.length > 500) throw new FormError("The description must be 500 characters or fewer.");

  return {
    // getAll = one value per ticked box. Only values from our fixed lists are kept.
    p_trades: TRADES.filter((trade) => formData.getAll("trade").includes(trade)),
    p_states: AUSTRALIAN_STATES.filter((state) => formData.getAll("state").includes(state)),
    p_description: description,
    p_email: email,
    p_phone: phone,
    p_listed: formData.get("listed") === "on",
    p_seen_updated_at: formData.get("updatedAt") || null,
  };
}
