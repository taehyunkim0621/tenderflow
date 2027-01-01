# Outcome and award

Status: **built.** Released on 30 December 2026.

## The problem

After the proposal is sent, the head contractor hears back from the client. TenderFlow should
record the result, let them offer packages to subcontractors, and tell each company that quoted
its own result.

## The flow

```text
Tender closed, proposal sent outside TenderFlow
   -> Waiting to hear
   -> Record the result
        Lost -> recorded privately -> optional "Tell them"
        Won  -> award packages, one at a time
                  quote older than an addendum -> the company accepts or declines
   -> Each company sees only its own result
```

## Recording the result

- **Successful** or **Unsuccessful** (stored as won or lost). Only after the tender has closed, and not if it was cancelled.
- Admins only.
- Recording tells nobody.
- After **Unsuccessful**, an optional **Notify subcontractors** button notifies every company with a submitted
  quote, after a confirmation that says how many. It can be pressed once.
- The result can be changed or removed until someone has been told (Notify subcontractors, or any award).
- While a result is recorded, the tender cannot be extended (which reopens it) or cancelled.

## Awarding

- One package at a time, by an admin, with a confirmation naming who will be told what.
- The company priced in the bid is filled in. Another company that quoted can be chosen instead,
  with an optional private reason.
- A package with no chosen quote can be awarded from the quotes received, or left alone. A
  package with no quotes is left alone. **Nothing forces every package to be awarded.**
- A withdrawn quote cannot be awarded. A quote with no amount (files only) needs the amount typed.
- The page shows how the awarded amounts differ from what the bid priced. The price to the
  client does not change.

### Quote older than an addendum

If an addendum affecting the package was issued after the quote was submitted or confirmed, the
award is **Awaiting acceptance**. The company accepts it at that price, or declines. It does not
expire; the head contractor can withdraw it at any time.

### Withdraw award

The head contractor can withdraw an award, waiting or accepted. The company is told, the record
is kept, and the package can be awarded again.

## What a subcontractor sees

| What happened | What they see |
|---|---|
| Awarded to them | **Awarded**, their price and the builder's contact |
| Waiting for them | **Accept or decline**, with the addendum linked |
| Awarded to another company | **Not selected** |
| Unsuccessful, and subcontractors notified | **Builder's tender was unsuccessful** |
| Their award withdrawn | **Award withdrawn** |
| They declined it | **Declined** |
| Nothing decided | **Quoted**, as now |

They never see another company's name or price, the margin, or the private reason. Their
Quoting / Quoted status is not changed.

On **My Tenders**, a package with a result moves out of its status group into **To accept**
(waiting for their answer), **Awarded** or **Not awarded**.

## Edge cases

1. **Others are told "Not selected" only when the award is accepted.** While one company is still
   deciding, the others hear nothing, because it may decline. An up-to-date quote counts as
   accepted at once.
2. **An awarded quote cannot be withdrawn by the subcontractor.** They contact the builder, who
   can withdraw the award. While it is awaiting acceptance, they can decline.
3. **No addendum can follow an award.** Addenda are only issued while a tender is open, and a
   tender with a result cannot be reopened.
4. **Any member of the subcontractor's company can accept or decline**, the same as confirming a
   price.

## Data model

```text
Tender ──0..1── Tender result                     won or lost
Trade package ──< Award >── Quote                 history: at most one live per package
User ──< Notification                             now about an addendum OR a result
```

**Tender result** (one per tender): won or lost, who recorded it and when, and when the
companies were told.

**Award** (many per package over time): the package, the quote, the amount at that moment, a
status (awaiting acceptance, awarded, declined, withdrawn), the private reason, and who and when.

- **Why not a column on the quote?** An award can be declined or withdrawn and then made again.
  A separate row for each keeps that history.
- **Only one live award per package**, enforced by the database with a *partial unique index*: a
  uniqueness rule that applies only to rows still awaiting acceptance or awarded.
- "Not selected" is **not stored**. It is worked out: the company quoted, and the package's
  accepted award is someone else's.

**Notifications** gain a kind (addendum, awarded, please accept, not selected, award withdrawn,
tender lost) and a link to the award or tender, since not every one is about an addendum now.

## Rules

- Enforced by the database, as elsewhere. Subcontractors cannot read the result or award tables;
  a function hands each company its own results only, so private columns never leave.
- Two people awarding the same package at once: the second is refused.
- An awarded quote cannot be withdrawn because its package has closed and cannot reopen.

## Build order

1. Database: tender result and awards, with tests.
2. Head contractor: record the result, award and withdraw.
3. Subcontractor: see results, accept and decline.
4. Notifications, including Notify subcontractors.

It is released once, after step 4, so nobody is awarded work they cannot be told about.

## Not in this feature

Contracts, emails (feature 7), explaining to a company why it was not selected, a result for a
cancelled client project, and an "in-house" label for packages left unawarded.
