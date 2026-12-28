# Iteration 2, feature 5: subcontractor profiles, directory and invitations

Status: built (all four build steps). Scope: `REQUIREMENTS.md` section 20.

## Goal

A head contractor finds subcontractors by trade and state, and invites them to quote a
trade package.

## Already built (Iteration 1)

Invitations are stored (one per company and package). Subcontractors see them on the
noticeboard, tender page and My Tenders. Only sample data can create one.

## Who can do what

| Action | Admin | Member |
|---|---|---|
| Subcontractor: edit the company profile and directory listing | Yes | No |
| Head contractor: search the directory, invite, cancel an invitation | Yes | Yes |

## Requirements

### Subcontractor profile

- Trades (one or more, from the same list as packages) and states serviced (one or more).
- Optional: short description, business email, business phone.
- **List us in the directory**: off until an admin turns it on. Listing needs at least one
  trade and one state. Turning it off removes the company from search.

### Directory

- Head contractors only. Filter by trade and state, search by company name, results in pages.
- Shows only the profile above. Never people's login emails, tracking or quotes.

### Invitations

- From a package: tick one or more subcontractors and invite them.
- Only while the tender is published, not closed, and the package is still taking quotes.
- A company cannot be invited twice to the same package.
- The head contractor sees who was invited to each package, when, and by which colleague.
- **Cancel invitation**: the company no longer shows as invited. Their own interest and
  quotes are kept. They can be invited again.
- Inviting does not restrict anything: other companies can still respond to the package.

## Security and data

- The directory is read through a database function that returns only listed companies and
  public profile fields. Head contractors get no direct access to company records.
- Invitations are created and cancelled only through functions that check company, tender
  and package.
- New: profile columns or table, `package_invitations.cancelled_at` and who invited.

## Build order

1. Subcontractor profile.
2. Head contractor directory with search.
3. Invite from a package.
4. Sent invitations and cancel.

## Limits

- **No email.** An invitation is seen only when the subcontractor opens the app.
- **Companies are not verified.** Anyone can sign up and list a company.

## Not in this feature

Inviting people who have no account, private (invite-only) tenders, saved contact lists,
seeing whether invited companies responded (feature 6).
