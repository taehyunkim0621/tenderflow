# Iteration 3, feature 2: bid summary

Status: agreed. Built. Scope: `REQUIREMENTS.md` section 21.

## Goal

A head contractor turns the selected quotes into a bid price, and prints a summary to prepare
the client submission from.

```text
Selected quotes + other costs = total cost
Total cost + margin %       = bid price (excluding GST)
```

## Requirements

- Other costs: a list of lines, each a description and an amount. Add, edit and remove them.
- Margin: one percentage, added to the total cost. No default; empty means none yet. The screen
  says "added to total cost", as "margin" and "markup" are used differently.
- Inclusions, exclusions and notes: free text for the client submission.
- The bid price is shown with what is still missing: packages not covered, prices not confirmed.
- A printable page for the client: project, bid price, GST and the total including GST,
  inclusions and exclusions. It never shows subcontractors, their prices, other costs or margin.
- A separate printable page for internal use, with everything.
- Can be changed after the tender closes. Not on a cancelled tender.

## Data model

```text
Tender ──0..1── Bid ──< BidCostLine
```

`bids`: one per tender, holding `margin_percent`, `inclusions`, `exclusions`, `notes`.
`bid_other_costs`: `description`, `amount`.

The selected quotes stay in `quote_selections`, and totals are worked out when the page loads,
not stored.

## Security

Only the tender's own company can read bids and cost lines, enforced by the database. Writes go
through database functions. Any member can edit.

## Not in this feature

Saved versions of a bid, spreadsheet export, a different margin per package, recording whether
the bid won (feature 3).
