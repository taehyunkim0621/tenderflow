# Google sign-in

Status: **built.** Released on 2 January 2027. Invite link with Google not yet tried.

A **Continue with Google** button on the log in and sign up pages. Email and password stay.

## How it works

```text
button -> Google's page -> Supabase -> /auth/callback -> signed in
```

This is called **OAuth**: Google checks who the person is and tells Supabase. TenderFlow never
sees their Google password. `/auth/callback` is a new route that turns the one-time code in the
address into a signed-in session.

## The one problem: no company name

A database trigger (`handle_new_user`) creates the company when an account is made, and refuses
the account if there is no company name. Google only gives a name and email.

**Change:** with no company name and no invite, make the account without a company. The app
already sends such a person to `/no-company`, which has a "create my own company" form. Its
wording changes to suit new people as well as removed ones.

This is safe: anyone signed in without a company can already create one there. The sign-up form
still requires a company name.

## Cases

| Who | What happens |
|---|---|
| New person | Google, then types a company name, then the noticeboard |
| Has a password account with that email | Supabase joins the two; same account and company |
| Invited, opens the invite link | Google, back to the link, presses **Join company** |
| Invited, but uses the log in page | Sent to `/no-company`, which says to open the invite link |
| Uses a different Google email to the invite | Told the invite is for another email (as now) |
| Head contractor | As now: we switch their company over with the existing script |

## Passwords

A Google-only account has no password, so `/account` says "You sign in with Google" and offers
to set one by email, in place of the change password form. An account with both shows the form.

## Security

- Google has confirmed the email, so no confirmation email is sent.
- The page to return to is checked with `safeNextPath`, so the button cannot send someone to
  another website.
- Someone could sign up with your email and a password and never confirm it. Supabase says it
  removes that unconfirmed login when you arrive with Google. To test: their password must no
  longer work. The company name they typed may remain.

## What you set up (free)

1. In Google Cloud Console: a project, a consent screen and an "OAuth client ID".
2. In Supabase: turn on the Google provider and paste the ID and secret there. Do not paste
   the secret into chat.

The Google screen will probably show the Supabase address, not TenderFlow's. Changing that
needs a paid custom domain.

## Build order

1. Database: the trigger change, with tests.
2. App: the button, the callback route, and the two wording changes.
3. Your Google setup, then test every row of the table with real Google accounts. To check
   while testing: setting a password on a Google account, and the unconfirmed case above.
4. Release.

No new tables and no new packages. One small function, `has_password`, for the account page.
