# Feature 7, step 3: confirm your email at sign-up

Status: **released and switched on** (2 January 2027).

## The problem

Anyone can sign up with an address that is not theirs. Now that TenderFlow sends email, it could
then email a stranger.

## The flow

```text
Sign up -> "Check your email" -> click the link -> press "Confirm my email" -> signed in
```

## Who sends it

**Supabase**, our login system, sends this one email itself, through the same Gmail account. The
app's `sendEmail` is not involved, so the Gmail settings are entered a second time, in the
Supabase dashboard.

## Screens

| Screen | What it shows |
|---|---|
| `/auth/check-email`, after sign-up | "Check your email", with the address and a **Send it again** button |
| `/auth/confirm` (the link) | A **Confirm my email** button |
| Link expired or already used | Says so, and offers to log in or send a new one |
| Log in before confirming | Goes to `/auth/check-email` |

**Why a button and not confirming on page load?** Some mail programs open links to scan them. A
scanner would use up the one-time link before the person clicked it.

The link also works on a different device from the one used to sign up.

## Accounts and invites

- **Existing accounts keep working.** Supabase marks an account as confirmed when it is created
  with confirmation switched off. We check the live database for exceptions before switching on.
- **Team invite links:** the new member must confirm too. The link is copied and passed on by
  hand, so it does not prove who owns the address.
- **Head contractors** are still approved by hand. Nothing changes.

## Behaviour to know

- Signing up with an address that already has an account: the live site shows "Check your email" but
  sends nothing, so nobody can find out who has an account. The page offers **Log in instead**.
  (The local setup says the account exists.)
- The company is created at sign-up, before confirmation, as now. Nobody can log in to it until
  confirmed. A mistyped address leaves an unused company behind.
- An invited member appears on the team page before they confirm.
- `EMAIL_SKIP` and `EMAIL_ALLOWED_TO` do **not** apply to Supabase's emails.

## Data model

No change. Supabase already stores whether an email is confirmed.

## Build order

1. The "Check your email" screen, the confirm page and the login message, tested on your
   computer with the local test inbox.
2. Release the app. It behaves as before while confirmation is off.
3. You change the live Supabase settings:
   - custom SMTP: the Gmail host, port, address and app password
   - Site URL: `https://tenderflow-six.vercel.app`
   - the "Confirm signup" email template, pointing at `/auth/confirm`
   - switch **Confirm email** on
4. Try it with a new `+alias` address, and log in with an existing account.

If something goes wrong, switching **Confirm email** off restores today's behaviour.

## Not in this step

Password reset (a natural next feature now that email works), changing your email address,
cleaning up unconfirmed accounts, and Google sign-in.
