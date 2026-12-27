# Iteration 2, feature 2: draft tenders

Status: built. Scope: `REQUIREMENTS.md` section 20.

## Goal

A head contractor can prepare a tender and its trade packages, privately, and come back to it.
Publishing is feature 3, so subcontractors see nothing new.

## Decisions

- Only the head contractor who created a **project** can edit it. Others can attach their own
  tender to it.
- The **estimated budget** is private to one tender. It is separate from the project's public
  value range.

- A tender belongs to the **company**, not to a person. Colleagues work on the same one.
- One tender per company per project. Retendering and tender rounds are left for later.

## Who can do what

| Action | Admin | Member |
|---|---|---|
| View the company's tenders | Yes | Yes |
| Create projects and draft tenders | Yes | Yes |
| Edit draft tenders and their packages | Yes | Yes |
| Delete draft tenders | Yes | No |
| Publish and cancel (feature 3) | Yes | No |
| Manage members | Yes | No |

A tender manager role can be added later if one admin becomes a bottleneck.

## Requirements

### Dashboard (`/builder`)

- Lists the company's own tenders only: project, status, opening and closing times, number of
  packages. Drafts first.
- A button to create a tender. A message when there are none.

### Create a tender

1. Choose an existing project, or create one: name, description, suburb, state, category and an
   optional public value range.
2. Enter opening and closing times, and optionally the private budget.
3. The tender is saved as `DRAFT`. A new project and its first tender are saved together: if
   either fails, neither is kept. Who created the tender is recorded privately.

- The project list offers the company's own projects and projects that already have a published
  tender. Another builder's unpublished project is never listed.
- One tender per company per project. If a colleague got there first, say so clearly.
- Closing must be after opening, and in the future.

### Trade packages

- Add, edit and remove packages on a draft tender: name, trade, scope of works, quote due time.
- A package is due after the tender opens and on or before it closes. The closing time cannot
  be moved earlier than a package's due time.

### Edit and delete

- Edit a draft tender's times and budget. An admin can delete a draft tender; its packages and
  private details go with it, all or nothing.
- Deleting asks for confirmation. A tender with documents cannot be deleted.
- The creator can edit a project only until one of its tenders is published. It stays locked
  even if that tender is later closed or cancelled.
- Published, closed, awarded and cancelled tenders are read-only here.

### All times

Entered and shown in Melbourne time (`Australia/Melbourne`, so daylight saving is handled),
and labelled.

### Editing at the same time

A save is refused if a colleague changed that project, tender or package since the page was
loaded. Each has its own version, so editing different packages never clashes.

The tender page shows which colleague created the draft.

## Security

- Every write is checked in the database: own company, head contractor, and tender still `DRAFT`.
- A head contractor reads its own drafts. Nobody else can.
- The status cannot be changed by this feature, including through the API.
- Inputs are validated again on the server.

## Database changes

- `projects.created_by_organisation_id`: who may edit it. Sample projects go to the builder whose
  tender on them opens first.
- New table `tender_private_details` (`tender_id`, `estimated_budget`, `created_by_user_id`), one
  per tender at most.
  **Why not a column on `tenders`?** Subcontractors can read every column of a published tender
  row, so a private value has to live in a table with its own rules.
- New RLS rules to read own drafts and projects. All writes go through database functions, so
  the browser gets no direct write access to these tables.

## Build order

1. Database rules and their tests.
2. Dashboard and read-only tender page.
3. Create tender and project.
4. Trade packages.
5. Edit and delete.

## Tests

- Database: another builder and a subcontractor cannot read or change a draft or its budget;
  nothing but a draft can be written; status cannot be changed; the deadline rule holds.
- App: create, edit and delete a draft with packages; form errors keep what was typed.

## Not in this feature

Publishing, closing and cancelling, documents, invitations and contacts (a tender needs a
contact before publishing, so that belongs to feature 3).

## Known limits

- Two builders can create the same project separately before either publishes. Merging projects is
left for later.
