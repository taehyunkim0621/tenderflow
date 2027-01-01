# Feature 7, step 1: email the existing notifications

Status: **built.** Released on 2 January 2027.

## The problem

Subcontractors and head contractors only learn about an addendum, an award or an answer if they
open TenderFlow and look.

## The three steps of feature 7

1. **Email the notifications the app already creates.** This document.
2. Email invitations.
3. Email confirmation at sign-up.

## The flow

```text
Someone does something (issue addendum, award, answer...)
   -> database saves the change and the notifications     as today
   -> the page responds straight away
   -> app server sends the emails                         new
```

## What is emailed, and to whom

Every notification is emailed to the person it belongs to. Nobody gets an email without also
having the notification in the app.

| Action | Who gets it |
|---|---|
| Addendum issued | Companies following an affected package |
| Awarded, please accept, withdrawn | The awarded company |
| Not selected | Other companies that quoted |
| Tender unsuccessful, once notified | Companies that quoted |
| Accepted or declined | The head contractor's admins |

## What it says

- **Subject:** the same sentence as on the Notifications page.
- **Body:** that sentence, then a link to `/notifications`.
- **Sender:** TenderFlow, from the Gmail account.
- No prices, notes, addendum text or attachments. Email is easy to forward.

Someone signed out is asked to log in and then opens Notifications themselves.

Opening the email does not mark the notification read.

## How it works

**Why the app sends, not the database.** The database already creates the notifications. The app
server has the mail password and the sending code, so it does the sending.

- `notifications` gets one column, `email_claimed_at`: empty means "not emailed yet".
- The migration fills it for every existing row, so **old notifications are never emailed**.
- A database function hands the app the waiting emails and fills the column in the same step, so
  two requests at once cannot send the same email. Only the server's secret key may call it,
  because it returns email addresses.
- After an action that creates notifications, the app calls Next.js `after()`, which runs code
  once the response has been sent. Nobody waits for Gmail.

**Trade-off:** each email is tried once. If Gmail is down it is lost, and logged on the server.
The in-app notification is still there. Retrying can be added later with a scheduled job, which
is more to set up than this needs now.

**Simpler option not chosen:** send directly inside each action without the new column. The app
would have to work out the recipients again, repeating rules the database already has.

## Settings

| Setting | Meaning |
|---|---|
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | The mail account |
| `EMAIL_ALLOWED_TO` | `*`, or the only addresses allowed |
| `EMAIL_SKIP` (new) | Addresses never emailed: `hc-test@email.com,sc-test@test.com` |
| `APP_URL` (new) | Start of the link, for example `https://tenderflow-six.vercel.app` |

## Testing

- **On your computer, with made-up accounts.** Supabase's local test inbox catches the emails
  without delivering them. It needs `smtp_port` switched on in `supabase/config.jsonc`, and the
  sender must allow a local server with no password.
- **On the live site, after release,** with `+builder` and `+sub` Gmail aliases.
- Database tests: who is handed which email, once only, and that signed-in users cannot call the
  function.

## Limits

- Gmail allows a few hundred emails a day.
- Emails from a personal Gmail address may land in spam.

## Build order

1. Database: the column and the function, with tests.
2. App: send after the five actions, tested with the local inbox.
3. Release: live database first, then the settings in Vercel, then the app.

## Not in this step

Invitations, sign-up confirmation, an unsubscribe or email preferences setting, retries, styled
(HTML) emails, and Google sign-in.
