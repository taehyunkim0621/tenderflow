# Iteration 2, feature 1: head contractor accounts

Status: built. Scope: `REQUIREMENTS.md` section 20.

## Goal

An approved head contractor can log in, sees head contractor pages only, and can invite
colleagues. Tenders come in feature 2.

## Approval (done by hand)

1. A builder asks the TenderFlow owner for an account.
2. The owner checks the business: the ABN is real and matches the company name, and the person
   works there (for example, by phoning the business on its published number).
3. The builder signs up with an email that has never been used on TenderFlow.
4. The owner runs a setup script that makes that account the admin of a head contractor company.
5. The admin invites colleagues from the Team page.

Until step 4 the account is an ordinary subcontractor account.

## Requirements

### Setup step

- A database function, `make_head_contractor`, run by the owner. The app and the public API
  cannot run it.
- Input: the account's email, and either a new company name or an existing head contractor
  company that has no users yet (such as the sample builders).
- Moves the account to that company as `ADMIN` and deletes the empty company signup created.
- Changes nothing, and says why, if the account does not exist, its company has other members or
  any saved tenders, tracking, invitations or quotes, or the target company already has users.
- All of it happens in one transaction.

### Where people land

| Signed in as | After login, or from `/login` and `/signup` | Navigation |
|---|---|---|
| Subcontractor | `/tenders` | Noticeboard, My Tenders, Team |
| Head contractor | `/builder` | Dashboard, Team |

- `/builder` shows the company name and says that tenders are coming next.
- The home page buttons follow the same rule.

### Access

- A head contractor opening `/tenders`, `/my-tenders` or `/documents` is sent to `/builder`.
- A subcontractor opening `/builder` is sent to `/tenders`.
- The check runs on the server, in every page, route and Server Action. Hiding a link is not
  access control.
- A head contractor cannot save tenders, track packages or create quotes, even by calling
  Supabase directly.

### Team

- `/team` works for both kinds of company: list members, invite, cancel an invite, remove a member.
- Only an admin can invite, cancel or remove.
- Someone who accepts a head contractor's invite joins as `MEMBER` of that company.
- The wording fits the reader: head contractor colleagues share tenders, not quotes.

## What has to change

- `require_admin_organisation()` (database): allow admins of both company types. New migration.
- `lib/current-subcontractor.ts`: add a matching head contractor check, and redirect the other
  type instead of showing an error.
- `lib/auth/actions.ts`, `lib/team/actions.ts`, `lib/supabase/proxy.ts`: choose the landing page
  by company type.
- `components/SiteHeader.tsx`, `AuthNav.tsx`, `HeroActions.tsx`: links by company type.
- New `app/builder/page.tsx`.

No new tables: `organisations.type` already records the difference.

## Tests

- Database: the setup step's success and each refusal; head contractor admin can invite and remove;
  a member cannot; head contractor cannot create tracking, watchlist or quote rows; one builder
  cannot see or change another's team.
- App: each row of "Where people land" and each rule under "Access".

## Not in this feature

Self-registration, an approval screen or pending status, email confirmation, a second admin or
admin handover, and anything to do with tenders.

## Known limits

- A head contractor member who is removed can still start a new subcontractor company.
- Signed-in head contractors can read published tenders through the API, as any signed-up user can.
- Email confirmation is off, so verify the person before running the script.
