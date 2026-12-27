"use server";

import { redirect } from "next/navigation";
import { getCurrentOrganisation, homePathFor } from "@/lib/current-organisation";
import { createClient } from "@/lib/supabase/server";
import { getInvitationPreview } from "@/lib/team/queries";
import type { AuthFormState } from "@/types/auth";

const MIN_PASSWORD_LENGTH = 8;
const MAX_COMPANY_NAME_LENGTH = 200; // same limit as the database

// Reads one text field from a submitted form (the value could be missing or a file).
function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function signup(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = readText(formData, "email").trim();
  const password = readText(formData, "password"); // never trimmed: spaces are allowed
  const companyName = readText(formData, "companyName").trim();
  const inviteToken = readText(formData, "inviteToken"); // empty for a normal signup

  const fail = (error: string): AuthFormState => ({ error, email, companyName });

  // Never trust the browser: check everything again here on the server.
  if (!email.includes("@")) return fail("Enter a valid email address.");
  // Joining by invite: the company already exists, so no name is asked for.
  if (!inviteToken && companyName.length === 0) return fail("Enter your company name.");
  if (companyName.length > MAX_COMPANY_NAME_LENGTH) {
    return fail(`Company name must be ${MAX_COMPANY_NAME_LENGTH} characters or fewer.`);
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return fail(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  // Checked here for a clear message; the signup trigger is what enforces it.
  if (inviteToken) {
    const invitation = await getInvitationPreview(inviteToken);
    if (!invitation) return fail("This invite link no longer works. Ask for a new one.");
    if (invitation.email !== email.toLowerCase()) {
      return fail("Use the email address the invite was sent to.");
    }
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    // The database trigger reads these: an invite token joins that company,
    // otherwise company_name creates a new one.
    options: {
      data: inviteToken ? { invite_token: inviteToken } : { company_name: companyName },
    },
  });

  if (error) {
    if (error.code === "user_already_exists" || error.code === "email_exists") {
      return fail(
        inviteToken
          ? "You already have an account. Log in, then open this invite link again."
          : "An account with this email already exists. Try logging in.",
      );
    }
    if (error.code === "weak_password") return fail(error.message);
    if (error.code === "over_request_rate_limit") {
      return fail("Too many attempts. Please wait a moment and try again.");
    }
    // Anything else (including a failed signup trigger): log the detail on the
    // server, show the visitor something generic.
    console.error("signup failed:", error.code, error.message);
    return fail("We could not create your account. Please try again.");
  }

  if (!data.session) {
    // Only happens if "Confirm email" is switched on in Supabase.
    return fail("Account created. Check your email to confirm it, then log in.");
  }

  // Someone joining by invite may be at a head contractor, so ask before choosing a page.
  redirect(homePathFor((await getCurrentOrganisation()).type));
}

export async function login(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = readText(formData, "email").trim();
  const password = readText(formData, "password");

  const fail = (error: string): AuthFormState => ({ error, email, companyName: "" });

  if (email.length === 0 || password.length === 0) {
    return fail("Enter your email and password.");
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    if (error.code === "over_request_rate_limit") {
      return fail("Too many attempts. Please wait a moment and try again.");
    }
    // Same message for "no such email" and "wrong password", so the form
    // can't be used to find out which emails have accounts.
    return fail("Incorrect email or password.");
  }

  redirect(homePathFor((await getCurrentOrganisation()).type));
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  // "local" ends the session in THIS browser only (the default would sign the
  // person out of every device).
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
