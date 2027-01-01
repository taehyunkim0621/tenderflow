"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/next-path";
import { getCurrentOrganisation, homePathFor } from "@/lib/current-organisation";
import { createClient } from "@/lib/supabase/server";
import { getInvitationPreview } from "@/lib/team/queries";
import type { ActionState } from "@/types/action-state";
import type { AuthFormState } from "@/types/auth";

const MIN_PASSWORD_LENGTH = 8;
const MAX_COMPANY_NAME_LENGTH = 200; // same limit as the database

// Reads one text field from a submitted form (the value could be missing or a file).
function readText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

// encodeURIComponent makes the address safe inside a URL ("+" and "@" have other meanings).
function checkEmailPath(email: string): string {
  return `/auth/check-email?email=${encodeURIComponent(email)}`;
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
    // "Confirm email" is on: there is no session until the emailed link is clicked.
    redirect(checkEmailPath(email));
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
    // The password was right, but the address has not been confirmed yet.
    if (error.code === "email_not_confirmed") {
      redirect(checkEmailPath(email));
    }
    // Same message for "no such email" and "wrong password", so the form
    // can't be used to find out which emails have accounts.
    return fail("Incorrect email or password.");
  }

  // "??" means: use the right-hand side if there is no page to go back to.
  const next = safeNextPath(readText(formData, "next"));
  redirect(next ?? homePathFor((await getCurrentOrganisation()).type));
}

// The "Continue with Google" button. Supabase gives us the address of Google's page, and
// Google sends the person back to /auth/callback.
export async function signInWithGoogle(formData: FormData): Promise<void> {
  const callback = new URL("/auth/callback", (await headers()).get("origin") ?? process.env.APP_URL);
  const next = safeNextPath(readText(formData, "next"));
  if (next) callback.searchParams.set("next", next);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    // "select_account": let the person pick which Google account to use.
    options: { redirectTo: callback.toString(), queryParams: { prompt: "select_account" } },
  });
  if (error || !data.url) {
    console.error("Google sign-in failed to start:", error?.message);
    redirect("/login?error=google");
  }
  redirect(data.url);
}

// Sends the sign-up link again. The answer is the same whether or not the address is
// waiting, so this cannot be used to find out who has an account.
export async function resendConfirmation(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = readText(formData, "email").trim();
  if (!email.includes("@")) return { error: "Enter a valid email address." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({ type: "signup", email });
  if (error) {
    console.error("resend failed:", error.code, error.message);
    return { error: "We could not send it just now. Please wait a minute and try again." };
  }
  return { error: null };
}

// The button on the page the emailed link opens. Confirming also signs the person in.
export async function confirmEmail(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: readText(formData, "tokenHash"),
    type: "email",
  });
  if (error) {
    return { error: "This link has expired or was already used. Log in, or ask for a new one below." };
  }
  redirect(homePathFor((await getCurrentOrganisation()).type));
}

// Emails a reset link. The answer is the same for every address, and even if sending
// fails, so this cannot be used to find out who has an account.
export async function requestPasswordReset(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const email = readText(formData, "email").trim();
  if (!email.includes("@")) return { error: "Enter a valid email address." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) console.error("password reset request failed:", error.code, error.message);
  return { error: null };
}

// Remembers which link has been used in this browser, for a second try (see below).
const RESET_COOKIE = "password-reset";

// The "Save password" button. The emailed token is only used here, never on opening the page.
export async function resetPassword(
  _previousState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const tokenHash = readText(formData, "tokenHash");
  const password = readText(formData, "password");
  // Checked BEFORE the token is used, so a short password does not waste the link.
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }

  const supabase = await createClient();
  const cookieStore = await cookies();
  const { data } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "recovery" });

  if (data.user) {
    cookieStore.set(RESET_COOKIE, `${data.user.id}:${tokenHash}`, {
      httpOnly: true, // page scripts cannot read it
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 10 * 60, // seconds
    });
  } else {
    // The token is spent. Carry on only if THIS link already signed in THIS person,
    // and saving failed. Never change the password of whoever happens to be logged in.
    const session = await supabase.auth.getClaims();
    const used = cookieStore.get(RESET_COOKIE)?.value;
    if (!session.data || used !== `${session.data.claims.sub}:${tokenHash}`) {
      return { error: "This link has expired or was already used. Ask for a new one below." };
    }
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "Choose a password you have not used before." };
    if (error.code === "weak_password") return { error: error.message };
    console.error("password reset failed:", error.code, error.message);
    return { error: "We could not save your password. Please try again." };
  }

  // Log out everywhere else, in case someone else knew the old password.
  await supabase.auth.signOut({ scope: "others" });
  cookieStore.delete(RESET_COOKIE);
  redirect(homePathFor((await getCurrentOrganisation()).type));
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  // "local" ends the session in THIS browser only (the default would sign the
  // person out of every device).
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
