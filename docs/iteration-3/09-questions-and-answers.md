# Questions and answers

Status: **built.** Released on 2 January 2027.

## The problem

A subcontractor who is unsure about the drawings or scope has to phone or email the builder.
Other companies pricing the same work never hear the answer.

## The flow

```text
Subcontractor asks on the tender page
   -> builder is notified and answers, choosing "Everyone" or "Only who asked"
   -> the company that asked is notified (and followers, if the answer is for everyone)
```

## Rules

| | |
|---|---|
| Who can ask | Any subcontractor, while the tender is open |
| About | The whole tender, or one trade package |
| Who can answer | Anyone at the head contractor, while the tender is open |
| Length | Question and answer: up to 2,000 characters |
| Spam limit | 10 unanswered questions per company on one tender |

- **Competitors never learn who asked.** Other companies see the question and answer only.
- **The builder does see who asked.**
- A question can name its company ("our price for Smith Electrical..."). So for **Everyone**, the
  builder can **reword the question** before publishing. The asker and builder keep the original.
- The builder chooses who sees the answer every time. Neither choice is pre-selected.
- A sent answer cannot be edited or deleted, as with addenda. To correct one, answer again with a
  new note on the same question.
- **An answer does not change the scope.** A change to drawings or scope still needs an addendum,
  and the answer box says so. Answers do not mark quotes as out of date.
- Unanswered questions stay visible to the asker and builder after closing, as "Not answered".

## Screens

| Screen | Who | What it shows |
|---|---|---|
| Tender page | Subcontractor | Published answers, own questions, and an **Ask a question** form |
| Tender page | Builder | All questions, unanswered first, with an answer form |

## Notifications and email

| Event | Who is told |
|---|---|
| New question | The head contractor's admins |
| Answer for the asker only | Everyone in the asking company |
| Answer for everyone | The asking company, and companies following that package (as for addenda) |
| A later note | The same people as the answer |

Emails hold one sentence and a link, never the question or answer. Opening the notification goes
to the tender page.

## Data model

```text
Tender ──< Question >── Organisation (asked it)
             └── 0..1 Trade package
```

One table, `tender_questions`: the question, then the answer, who can see it, and the published
wording. A follow-up correction goes in a small `question_notes` table, one row per note.

- Subcontractors do **not** read the table. A database function hands them only what they may
  see, without the asker's identity.
- Writes go through functions that check the company, the tender is open and the limit.

## Build order

1. Database: ask, answer and read, with tests for who sees what.
2. Screens: subcontractor, then builder.
3. Notifications and email.
4. Release: live database, then the app. No new settings.

## Not in this feature

Attachments, replies back and forth, questions to other subcontractors, and editing or
withdrawing a question.
