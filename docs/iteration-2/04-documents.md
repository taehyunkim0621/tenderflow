# Iteration 2, feature 4: documents

Status: built (all four build steps).

To do later: drop the unused `documents.trade_package_id` column, after this is live.

## Goal

A head contractor uploads drawings and specifications to a tender, issues new revisions, and
says which trade packages each one belongs to.

## Already built (Iteration 1)

Document and revision tables, a private file bucket, and the subcontractor view with earlier
revisions and downloads. Only the sample data can add files.

## Who can do what

| Action | Admin | Member |
|---|---|---|
| Upload a document or a new revision | Yes | Yes |
| Edit title, number, category, package assignment | Yes | Yes |
| Delete a document from a draft tender | Yes | Yes |
| Withdraw a revision or document from a published tender | Yes | No |

## Requirements

### Upload

- File, title, category, revision label, and optionally document number and a note.
- PDF, PNG, JPEG, Word (.docx) and Excel (.xlsx), up to 50 MB each, one at a time.
- The browser sends the file straight to storage, with permission given by our server for that
  one file. It cannot go through the app: the host limits request size to a few MB.
- A document appears only once its file has arrived.

### Revisions

- A new revision replaces the current one. Earlier ones stay, marked superseded.
- A revision is never edited or overwritten. A correction is another revision.

### Packages

- A document applies to the whole tender, or to one or more packages (tick boxes).
- Needs a join table; existing assignments are moved into it.
- Removing a package from a draft unassigns its documents and keeps them.

### By tender state

| State | Allowed |
|---|---|
| Draft | Everything, including delete |
| Open | Add documents and revisions, edit details and assignment, withdraw |
| Closed | Nothing new. Withdraw only |
| Cancelled | Nothing |

### Withdraw

For a file that should not have been sent: one revision, or the whole document. There is no
undo. Subcontractors can no longer see or download it. If the current revision is withdrawn,
the one before it becomes current.
It is kept, and the head contractor still sees it, marked "Withdrawn". It cannot take back
copies already downloaded.

## Telling subcontractors

After publishing, adding, revising, withdrawing or reassigning a document marks the affected
packages "Documents changed", on the tender page and in My Tenders. It does not name the file.
The notice is hidden once the package stops taking quotes, and returns if the tender is
reopened. It only reaches people who open the app: email notices are not built.

## Who sees documents

Unchanged: every signed-in user can see documents of published tenders. Limiting them to
invited companies is left to feature 5.

## Security and data

- Only the tender's own company can upload, and only into that tender's folder. The database
  chooses the file path, not the browser.
- Type and size are limited by the storage bucket, and the server checks that the contents
  match the type (programs, scripts and macro files are refused). Not virus scanned.
- Draft documents are visible to the owning company only.

## Build order

1. Upload to a draft and view it.
2. New revisions, and delete from drafts.
3. Package assignment (many-to-many).
4. Published tenders: add, revise, withdraw.

## Not in this feature

Addenda and notifications (feature 8), multiple file upload, ZIP and CAD files, previews,
quote attachments (feature 7).
