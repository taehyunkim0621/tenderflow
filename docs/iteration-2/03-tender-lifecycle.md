# Iteration 2, feature 3: publish, extend, close and cancel

Status: built (all four build steps). A tender closed early shows "Closed early" to
subcontractors instead of its original closing date. Scope: `REQUIREMENTS.md` section 20.

## Goal

A head contractor's admin can publish a draft so subcontractors can respond to it, and later
extend, close or cancel it.

## States

```text
DRAFT --publish--> OPEN --closing time passes, or admin closes--> CLOSED
                    ^                                              |
                    +-------------------- extend ------------------+
          OPEN or CLOSED --cancel--> CANCELLED   (final)
```

- A passed closing time needs no status change: the tender already counts as closed.
- Closed is not "archived". Archiving is not needed yet. `AWARDED` is out of scope.

## Who can do what

| Action | Admin | Member |
|---|---|---|
| Publish, extend, close, cancel | Yes | No |
| Edit a published tender (see below) | Yes | Yes |
| Add a contact person | Yes | Yes |

## Requirements

### Contact person

- Choose the tender's contact from the company's contacts, or add one: name, email, and
  optionally job title and phone. Subcontractors see it, so it is needed before publishing.

### Publish

- Needs: a contact, at least one trade package, a closing time in the future and every package
  due in the future.
- Asks for confirmation, saying what subcontractors will see. The budget stays private.
- With a future opening time it shows as "Opening soon" and takes no responses until then.
- There is no unpublish and no delete. Use cancel.

### While open

| What | Rule |
|---|---|
| Opening time | Locked |
| Closing and package due times | Later only, using "extend" |
| Packages | Can be added, not removed. Trade is locked |
| Package name and scope | Editable; subcontractors see "Updated" with the date |
| Contact, private budget | Editable |
| A package past its due time | Locked |
| Project details | Locked |

### Close early

- Stops all responses at once. The dates are not changed.

### Extend (also reopens)

- A new closing time and new package due times, none earlier than before, closing in the future.
- A package left with a past due time stays closed.
- Subcontractors see that the tender was extended.

### Cancel

- Stops all responses for good. Subcontractors see "Cancelled", including in My Tenders.

Contacts are private until a published tender uses them: signed-in users can no longer read
every company's contacts.

## What closed and cancelled mean

- **Subcontractors** cannot show interest, decline, start quoting, or save, submit or withdraw
  quotes. They can still read the tender, documents and their own quotes. Nothing is deleted.
- **Head contractors** can still view it. They cannot change packages or (later) invite.

## Security and data

- Status changes only through database functions that check company, admin role and the current
  status. No direct writes.
- Publishing rules are enforced in the database, not only by hiding buttons.
- Edits and lifecycle actions use the version check, so a stale page cannot publish or cancel.
- New: `tenders.extended_at`, and functions to add contacts, publish, close, extend and cancel.

## Build order

1. Contacts and publish.
2. Editing while open.
3. Close, extend and cancel.
4. What subcontractors see: "Updated", "Extended", cancelled in My Tenders.

## Tests

- Database: each allowed move and each refused one; member refused; publishing requirements;
  dates cannot move earlier; after close or cancel every subcontractor response is refused.
- App: publish a tender, then respond to it as a subcontractor; close, extend and cancel it.

## Not in this feature

Notifications and addenda (feature 8), invitations (feature 5), documents (feature 4), separate
package contacts, awarding and archiving.
