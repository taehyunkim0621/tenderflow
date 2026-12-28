# Iteration 2, feature 7: quote review and comparison

Status: built (all three build steps). Scope: `REQUIREMENTS.md` section 20.

## Goal

A head contractor reads the quotes submitted for each package and compares their prices.
Subcontractors can attach their quote as a file.

## Proposed decisions

| Question | Decision |
|---|---|
| When can the head contractor see a quote? | As soon as it is submitted, so gaps and odd prices can be chased before the deadline. |
| GST | Amounts are excluding GST, and the form says so. |
| Must a quote have content? | Yes: an amount, an attachment, or both. |

## Requirements

### Head contractor

- On each package: every company with a submitted quote, its current amount, when it was
  submitted and its attachments. Sorted by amount, lowest first; "No amount" last.
- "Current" is the latest submitted quote that has not been withdrawn.
- History per company: earlier and withdrawn quotes, marked as such.
- Withdrawing the current quote makes the one before it current again. It is then marked
  "A later quote was withdrawn on [date]", so an old price is not mistaken for a new one.
- Admins and members see the same. Still readable after close or cancel.
- Nothing is selected or awarded.

### Subcontractor

- Attach files to a draft (attaching the first file creates the draft if there is none): PDF, Word, Excel or image, up to 50 MB each, five per quote.
- Attachments can be removed from a draft. After submitting they are fixed; to change them,
  submit a revised quote.
- A note on the form: submitting sends the amount and attachments to the head contractor.
- Their quotes are labelled current, replaced or withdrawn.
- Before withdrawing the current quote, they are told which earlier quote (and amount) will
  become current, or that they will have no quote left.
- Existing rules are unchanged: submit and withdraw only while the package takes quotes.

### What is shared

| Shown to the head contractor | Never shown |
|---|---|
| Submitted and withdrawn quotes: amount, dates, attachments | Drafts and their attachments |
| Company name | Internal notes, which people's accounts did what |

No subcontractor can see another company's quote or attachment.

Quotes submitted before this feature also become visible.

## Security

- Head contractors get no direct access to the quote table, because it holds internal notes.
  They read quotes through a function that selects only the shared columns, for their own
  tenders only.
- Attachments are in private storage. The database chooses each file's path. Download links
  are short-lived and checked for every request.

## File checks

- The browser's checks are only for convenience. Supabase enforces the rules.
- The storage bucket refuses files over 50 MB or of a type not on the list, and the database
  records the size and type that storage reports, not what the page sends.
- Our server also reads each uploaded file and rejects one whose contents do not match its
  name, including Office files with macros. The database will not record an unchecked file.
  Built for tender documents; quote attachments must use the same check.
- Limit: this is not virus scanning.

## Build order

1. Head contractor sees and compares amounts and history (released with the "ex GST" label and
   the notice on the form).
2. Subcontractors attach files to a draft.
3. Head contractor downloads attachments; the "amount or attachment" rule.

## Not in this feature

Awarding, a message to the head contractor (put inclusions and exclusions in the attachment),
comparing what each price includes, export, email.
