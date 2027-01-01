"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { ActionState } from "@/types/action-state";

const MIN_PASSWORD_LENGTH = 8; // same as sign-up

export async function changePassword(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = data?.claims.email;
  if (!email) redirect("/login");

  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }

  // Ask for the old password, so someone at an unlocked computer cannot take the account.
  // Supabase has no "check password" call, so we log in again with it.
  const check = await supabase.auth.signInWithPassword({ email, password: current });
  if (check.error) {
    if (check.error.code === "over_request_rate_limit") {
      return { error: "Too many attempts. Please wait a moment and try again." };
    }
    return { error: "Your current password is not right." };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "Choose a different password." };
    if (error.code === "weak_password") return { error: error.message };
    console.error("password change failed:", error.code, error.message);
    return { error: "We could not save your password. Please try again." };
  }

  // Log out everywhere else, as after a password reset.
  await supabase.auth.signOut({ scope: "others" });
  revalidatePath("/account");
  return { error: null };
}
