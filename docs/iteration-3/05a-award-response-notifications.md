# Accept and decline notifications

Status: **built.** Released on 1 January 2027.

## The problem

A head contractor offers a package using a quote older than an addendum, so the subcontractor
must accept or decline. The head contractor is not told the answer. They have to open the result
page and look. A decline is urgent, because the package needs someone else.

## The flow

```text
Head contractor awards           -> Awaiting acceptance
Subcontractor accepts/declines   -> head contractor's admins are notified
Admin opens the notification     -> the tender's Outcome and awards page
```

## Who is told

**Every admin of the head contractor's company.** Only admins can award, so they are the people
who can act on the answer.

- Simpler option: tell only the admin who made the award. The answer would be missed if they are
  away.
- Wider option: tell the whole company. Members could read it but not act on it.

## What it says

| Answer | Message |
|---|---|
| Accepted | **Bright Spark Electrical accepted Electrical on Docklands Tower** |
| Declined | **Bright Spark Electrical declined Electrical on Docklands Tower** |

The date and time appear underneath. No price and no reason. (A subcontractor cannot give a
reason when declining today.)

## Where it appears

- A **Notifications** link in the head contractor's header, with the unread count, as
  subcontractors have.
- The same `/notifications` page, for both kinds of company. Opening a notification marks it read
  and goes to the right page for that kind of company.
- The link and page are shown to members too. Their list is empty for now.

## When nothing is sent

- A quote that is up to date is awarded at once. There is nothing to accept.
- A head contractor withdrawing an award. It is their own action.
- Answers given before this is released.

## Data model

No new table. A notification is still one row for one person.

```text
Award ──< Notification >── User
```

- Two new kinds: `AWARD_ACCEPTED` and `AWARD_DECLINED`.
- The row stores the tender and package, as award notifications do now, plus the **award**.
- **Why the award?** A package can be offered, declined and offered to another company. The
  tender and package alone do not say which company answered.

## Rules

- Enforced by the database. A **trigger** (code the database runs when a row changes) adds the
  notifications when an award's status changes, so the answer and the message are saved together.
- A person reads only their own notifications, as now.
- The company name comes from the database with the notification, without giving head
  contractors any wider access to subcontractor records.

## Build order

1. Database: the new kinds, the award link and the trigger, with tests.
2. Screens: the header link and count, and the notifications page for head contractors.

It is released once: the live database first, then the app.

## Not in this feature

Email (feature 7), notifying head contractors about anything else (new quotes, invitation
responses), a reason for declining, and a "mark all as read" button.
