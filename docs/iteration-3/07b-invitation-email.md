# Feature 7, step 2: notify and email invitations

Status: **built.** Released on 2 January 2027.

## The problem

An invitation creates no notification, so a subcontractor only finds it by opening TenderFlow
and looking.

## The flow

```text
Builder invites companies to a package
   -> database saves the invitations and one notification per person
   -> app server emails them (the step 1 code)
```

## Who is told, and what

**Everyone in the invited company**, as for awards.

| | |
|---|---|
| Message | **Test Builder invited you to quote Electrical on Docklands Tower** |
| Where | The Notifications page and email |
| Opening it | The tender page |

As in step 1: no prices or scope text in the email.

## When something is sent

| Action | Sent? |
|---|---|
| Invite a company | Yes |
| Invite a company that is already invited | No. Nothing changes |
| Invite again after cancelling | Yes, it is a new invitation |
| Cancel an invitation | No |
| Invitations that exist before release | No, no backlog |

Cancelling sends nothing to keep this step small. The old notification stays and opens the
tender page, which no longer shows the company as invited.

## Data model

No new table or column.

```text
Package invitation -> Notification >── User
```

- One new kind, `INVITED`, carrying the tender and package.
- A **trigger** (code the database runs when a row changes) adds the notifications when an
  invitation is created or revived, so both are saved together.

## App changes

- The invite action gets the same `after(sendNotificationEmails)` line as step 1.
- One new sentence for the new kind, and the subcontractor page's introduction mentions
  invitations.
- One invite can cover up to 50 companies, so the sender **reuses one mail connection** for a
  batch and does not log in to Gmail once per email.

## Limits

- Gmail allows a few hundred emails a day, and one big invite can use many of them.
- A very large batch could outlast the time Vercel allows a request. Unsent emails would be
  lost, with the notifications still in the app. A scheduled job would fix this if it happens.

## Testing

- Database tests for each row of the "when" table.
- On your computer with dummy accounts and the local test inbox.
- On the live site after release: the `+sub` company must be **listed in the directory**.

## Build order

1. Database: the new kind, then the trigger (two migrations, because Postgres cannot add a
   kind and use it in one), with tests.
2. App.
3. Release: live database first, then the app. No new settings in Vercel.

## Not in this step

Telling a company its invitation was cancelled, reminders before quotes are due, inviting
people who have no account, and sign-up confirmation (step 3).
