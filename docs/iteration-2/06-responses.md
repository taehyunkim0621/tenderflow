# Iteration 2, feature 6: responses and quote coverage

Status: built (all three build steps). Scope: `REQUIREMENTS.md` section 20.

## Goal

A head contractor sees, for each package, which companies are interested in quoting it, so
they know where to chase more prices.

## Decision

The head contractor sees every company that responded, invited or not. Seeing only invited
companies would make a package look empty while others were preparing quotes.

## Requirements

### On the head contractor's tender page (published tenders)

- For each package, counts of: invited with no response, interested, quoting, quoted, not
  quoting.
- A list of those companies with their status, whether they were invited, when the status
  last changed, and the reason if they are not quoting.
- A company that is both invited and responding appears once.
- A package with nobody quoting or quoted is highlighted.
- Admins and members see the same.
- Still visible after the tender closes or is cancelled.

### What is shared

| Shown to the head contractor | Never shown |
|---|---|
| Company name | People's login emails |
| Status and date | Saved tenders (watchlist) |
| Reason for not quoting | Draft quotes, internal quote notes |
| Directory contact details, if listed | Prices (feature 7) |

### On the subcontractor's side

- A line near the response buttons: the head contractor can see your company's response.
- Responses made before this feature also become visible.

## Security

- Responses are read through a database function limited to the company's own tenders.
  Head contractors get no direct access to the tracking or quote tables.
- "Quoted" comes from the package status only. No quote is read.

## Build order

1. Counts and highlighting on each package.
2. The company list.
3. The notice to subcontractors (released together with 1 and 2).

## Not in this feature

Prices and comparison (feature 7), reminders or messages to subcontractors, email.
