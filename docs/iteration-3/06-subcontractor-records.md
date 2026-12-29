# Subcontractor records

Status: **agreed.** Nothing is built.

## The problem

A head contractor invites and receives quotes from the same companies across many tenders, but
has to open each tender to remember how it went. They need one private file per company.

## The flow

```text
Subcontractors
   My subcontractors  -> companies you have dealt with
   Directory          -> find new ones (as now)
        -> Company page: details, your history, rating, notes
```

## Which companies are in "My subcontractors"

Any company that you have invited (and not cancelled), or that has shown interest, declined or
submitted a quote on one of your tenders. Listed in the directory or not. Draft quotes and saved
tenders never count.

## The company page

- **Details:** name, trades, states, description, email and phone from their profile.
- **History with you:** one line per package: tender, package, whether invited, their response,
  their latest submitted price, and the result (awarded, waiting, declined, withdrawn, not
  selected). Newest first. Worked out from existing records, never copied.
- A directory company you have not dealt with has a page too, with an empty history.
- A company you have noted or rated keeps its page, even if it later leaves the directory.

## Rating

- One rating, 1 to 5, per company, shared by your team. It can be changed or cleared.
- **Only for a company with an accepted award from you.** A rating is about having given them
  work. Quoting alone is not enough.
- An award is only possible on a closed, successful tender, so no separate check is needed.
- If that award is later withdrawn and they have no other, the rating is kept but cannot be
  changed, only cleared.

## Notes

- Dated text with the author's name, for any company that has a page.
- Anyone on your team can add one. The author or an admin can delete it. No editing.

## Privacy

- Ratings and notes are never readable by subcontractors or other head contractors.
- A company is not told it has been rated or noted.

## Data model

```text
Head contractor ──< Company rating >── Subcontractor     at most one per pair
Head contractor ──< Company note   >── Subcontractor     many per pair
```

**Company rating:** the two companies, 1 to 5, who set it and when.
**Company note:** the two companies, the text (up to 2000 characters), who wrote it and when.

These are the only new tables. "Has an accepted award" is checked by the database when a rating
is saved, not only hidden on screen.

## Build order

1. Database: the two tables, the list and history functions, with tests.
2. "My subcontractors" list and the company page with history.
3. Rating and notes.

Released once, after step 3.

## Not in this feature

Separate scores for price or quality, rating work done outside TenderFlow, sorting or filtering
by rating, ratings shown while choosing quotes, and subcontractors rating head contractors.
