# Iteration 3, feature 1: quote selection

Status: agreed. Built. Scope: `REQUIREMENTS.md` section 21.

## Goal

A head contractor picks the quote they are pricing into their bid for each trade package, and
sees what is still uncovered and what the selected quotes add up to.

Selecting is private and can be changed. It is not an award and nobody is told.

## Requirements

- On each package, choose one submitted, current quote. Change it or clear it at any time,
  including after the tender closes. Not on a cancelled tender.
- An optional private reason, for example "includes scaffolding".
- A quote sent without an amount (files only) can be selected by typing the price from the file.
- A tender summary: each package with its selected company and price, the packages with none,
  and the total excluding GST.
- A quote submitted before an addendum affecting its package, and not confirmed since, can
  still be selected. It is marked where it is chosen and in the summary, and the summary counts
  such prices. Only the company revising or confirming clears the mark; selecting does not.
- A warning on a selection when the company has sent a newer quote, or withdrawn the selected
  one. A replaced price stays in the total; a withdrawn one does not.

## Data model

```text
TradePackage ──0..1── QuoteSelection ──1── Quote
```

`quote_selections`

| Column | Meaning |
|---|---|
| `trade_package_id` | the package; unique, so one selection each |
| `quote_id` | the chosen quote; must be a quote for that package |
| `amount` | only when the quote has no amount of its own |
| `reason` | private, optional |
| `selected_by_user_id`, `selected_at` | who chose, and when |

- A separate table, not a column on `quotes`: subcontractors can read their own quotes, and
  must never learn whether they were selected.
- It points at one exact quote. A revised quote is a new row, so the selection never moves to a
  new price by itself.

## Security

- Only the tender's own company can read selections, enforced by the database.
- Writes go through database functions. Any member can select.

## Not in this feature

Margin and own costs, export (feature 2), award and telling subcontractors (feature 3).
