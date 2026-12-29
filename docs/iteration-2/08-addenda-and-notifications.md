# Iteration 2, feature 8: addenda and notifications

Status: decisions agreed. All four build steps are built. Scope: `REQUIREMENTS.md` section 20.

## Goal

After publishing, a head contractor announces changes formally, with an explanation, and the
subcontractors affected are told in the app.

An **addendum** is a numbered notice on one tender: "Addendum 2: revised electrical drawings".

## Decisions

| Question | Decision |
|---|---|
| Can documents still be added to a published tender without an addendum? | No. New documents and revisions are prepared in a draft addendum and appear when it is issued. |
| Who can issue? | Admins. Members can prepare the draft. |
| Who is notified? | Companies invited to, interested in, quoting or having quoted an affected package. Not those who declined. |

## Requirements

### Head contractor (published, open tenders)

- Start a draft addendum: title, description, and the affected packages or the whole tender.
- Add new documents or revisions to it. An addendum may also have none (a clarification).
- One draft per tender at a time. It can be edited or discarded.
- Issue it. It gets the next number and cannot be changed or deleted; a correction is another
  addendum.
- Withdrawing a wrongly sent file stays immediate, without an addendum, as today.
- On each quote received: "Submitted before Addendum 2", when a later addendum affects its
  package.

### Subcontractor

- The tender page lists issued addenda, newest first, with their documents. Every signed-in
  user who can see the tender can read them.
- Drafts and their files are invisible.
- A company with a quote from before an addendum is told to check it and revise if needed.
- It can instead choose "My price still stands": the amount and files are unchanged, and the
  head contractor sees that the price was confirmed after the addendum. A later addendum asks
  again. Only while the package is open for responses.

### Notifications

- One per person in each notified company, created when the addendum is issued.
- A count in the navigation bar, a list page, and read when opened.
- In the app only. No email.
- They replace the "Documents changed" notice for additions and revisions; it remains for
  withdrawals.

## Security

- Draft addenda and their documents are readable only by the tender's own company, enforced
  by the database and file storage, not by hiding them on the page.
- Issuing is one database step: publish the addendum, its documents and the notifications
  together, or none of them.
- A person reads and marks only their own notifications.

## Build order

1. Draft and issue an addendum with a description and affected packages; list it on both
   tender pages.
2. Documents in an addendum, and no more direct uploads to published tenders.
3. Notifications: count, list, read.
4. "Submitted before Addendum N" on quotes.

## Not in this feature

Email, acknowledgement by subcontractors, changing dates through an addendum (use extend),
notifications for other events such as invitations.
