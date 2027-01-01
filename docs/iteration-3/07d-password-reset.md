# Password reset

Status: **released** (2 January 2027). The reset email works on the live site.

## The problem

Someone who forgets their password has no way back in.

## The flow

```text
Log in page -> "Forgot password?" -> enter email -> "Check your email"
   -> click the link -> type a new password -> signed in
```

## Screens

| Screen | What it shows |
|---|---|
| Log in | A **Forgot password?** link |
| `/auth/forgot` | An email field and **Send reset link** |
| `/auth/reset` (the link) | A new password field and **Save password** |
| Link expired or used | Says so, with a link to ask again |

## Rules

- **Same answer for every address:** "If that address has an account, we have sent a link." This
  stops people finding out who has one.
- The password is at least 8 characters, as at sign-up.
- The link works once and expires (one hour in the local settings).
- Opening the link changes nothing. Only **Save password** uses it, because mail scanners open
  links.
- After the change, **other devices are logged out**, in case someone else knew the old password.
  This can take up to an hour: a device keeps its current short-lived access token until it expires.

## How it works

Supabase stores the one-time token and sends the email, as for sign-up confirmation.

```text
/auth/forgot   resetPasswordForEmail(email)
/auth/reset    verifyOtp(token)  ->  updateUser(password)  ->  sign out other devices
```

`verifyOtp` signs the person in. If saving then fails (for example, the same password as before),
they stay on the page and can try again without a new link.

## Data model

No change.

## Build order

1. Screens and the local email template, tested with the local test inbox.
2. Release the app.
3. You paste the **Reset password** email template into the Supabase dashboard. The mail settings
   are already there.

## Not in this feature

Changing your email address, and an admin resetting someone else's password.

## Added later: change password while signed in

On `/account`, reached from **Account** in the header. It asks for the current password, so
someone at an unlocked computer cannot take over the account, then logs out other devices.
