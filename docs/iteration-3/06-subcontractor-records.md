# Subcontractor records

Status: **built.** Released on 30 December 2026.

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
- A company you have noted keeps its page, even if it later leaves the directory.

## Rating

- Each **accepted award** can be rated 1 to 5, on its line in the company's history. One rating
  per awarded package, shared by your team, with an optional written **review** (up to 1000
  characters) and who wrote it. It can be changed or deleted.
- The company's score is the **average** of those ratings, worked out, never stored.
- An offer still waiting, or declined, cannot be rated.
- If an award is withdrawn, its rating stops counting.

## Notes

- Dated text with the author's name, for any company that has a page.
- Anyone on your team can add one. The author or an admin can delete it. No editing.

## Privacy

- Ratings and notes are never readable by subcontractors or other head contractors.
- A company is not told it has been rated or noted.

## Data model

```text
Award ──0..1── Award rating                                  one per awarded package
Head contractor ──< Company note >── Subcontractor           many per pair
```

**Award rating:** the award, 1 to 5, the review text, who set it and when. The award already says which builder,
company and package.
**Company note:** the two companies, the text (up to 2000 characters), who wrote it and when.

These are the only new tables. "The award is accepted" is checked by the database when a rating
is saved, not only hidden on screen.

## Build order

1. Database: the two tables, the list and history functions, with tests.
2. "My subcontractors" list and the company page with history.
3. Rating and notes.

Released once, after step 3.

## Not in this feature

Separate scores for price or quality, rating work done outside TenderFlow, sorting or filtering
by rating, ratings shown while choosing quotes, and subcontractors rating head contractors.
