# TenderFlow

A construction tender management app. Subcontractors browse tenders, read documents,
respond to trade packages and track their quotes. This is also a learning project for
React, Next.js, TypeScript and database design.

See [REQUIREMENTS.md](REQUIREMENTS.md) for the scope.

**Stack:** Next.js (App Router), React, TypeScript, Tailwind CSS and Supabase
(Postgres database, login and file storage).

## How it fits together

```text
Browser  →  Next.js app (localhost:3000)  →  Supabase (127.0.0.1:54321)
```

The app and Supabase are **two separate programs**, and both need to be running.
If Supabase is stopped, pages become very slow or fail, and the terminal shows
`fetch failed`.

## What you need

- Node.js 20.9 or newer
- Docker or Podman (local Supabase runs in containers)

The Supabase CLI is a development dependency, so `npm install` provides it. Run it with
`npx supabase` from the project folder.

**Podman only:** run these in each new terminal before any `supabase` command.

```bash
systemctl --user start podman.socket
export DOCKER_HOST=unix:///run/user/$(id -u)/podman/podman.sock
```

## First-time setup

1. Install the packages:

   ```bash
   npm install
   ```

2. Start Supabase. The first run downloads the images and creates the database from
   the files in `supabase/migrations/`, including the sample tenders.

   ```bash
   npx supabase start
   ```

3. Create a file called `.env.local` in the project root. `npx supabase status` prints
   the values.

   ```bash
   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<the publishable key>
   SUPABASE_SECRET_KEY=<the secret key>
   ```

   The secret key is used only by the server, to check uploaded files. It bypasses the
   database's access rules: never give it a `NEXT_PUBLIC_` name, and never commit this file.

4. Start the app, open <http://localhost:3000> and sign up. Then open the local test inbox at
   <http://127.0.0.1:54324> and click the confirmation link. Each signup creates a new
   subcontractor company.

   ```bash
   npm run dev
   ```

## Every day

```bash
npx supabase start   # start the database
npm run dev          # start the app (Ctrl+C to stop)
npx supabase stop    # stop the database when finished; your data is kept
```

`npm run dev` builds each page the first time you open it, so first visits are slower.
To try the app at real speed:

```bash
npm run build && npm start
```

## Sample data (local only)

Migrations add the head contractors, projects, tenders and trade packages. Two optional
scripts add more. Their dates are fixed, so some tenders show as closed over time.

**Documents** (placeholder PDFs). Use the secret key printed by `npx supabase status`.
This key skips all security rules, so only pass it on the command line like this.

```bash
SUPABASE_URL=http://127.0.0.1:54321 \
SUPABASE_SECRET_KEY=<secret key> \
node supabase/dev-seed/documents.mjs
```

**Contacts** (fictional people at the head contractors):

```bash
npx supabase db query -f supabase/dev-seed/contacts.sql
```

**Saved tenders, invitations and quotes** for one account. First sign up in the app,
then put that account's email in `dev_email` near the top of
`supabase/dev-seed/personal_activity.sql`, and run:

```bash
npx supabase db query -f supabase/dev-seed/personal_activity.sql
```

## Checks

```bash
npx tsc --noEmit   # type errors
npm run lint       # code style and common mistakes
npm run build      # production build
```

**Database tests** check the security rules inside the database. They need Supabase
running, and they undo their own changes. A passing row shows `t`; look for any `f`.

```bash
for test in closing_times contacts invitations quotes documents rules head_contractors draft_tenders tender_lifecycle document_uploads company_profiles quote_review addenda quote_selection bids head_contractor_profile company_documents past_projects proposals proposal_files; do
  docker exec -i supabase_db_tenderflow psql -U postgres -d postgres \
    -v ON_ERROR_STOP=1 -P pager=off < supabase/dev-tests/$test.sql
done
```

With Podman, use `podman exec` instead of `docker exec`.

One more test checks that two colleagues acting at the same moment cannot corrupt a quote's
status. It needs two database connections, so it is a script (it cleans up after itself):

```bash
bash supabase/dev-tests/races.sh          # Podman
DB_CLI=docker bash supabase/dev-tests/races.sh
```

## Approving a head contractor

Head contractors are approved by hand. Check the business first, have the person sign up with a
new email, then run this against the database (as its owner, for example in the Supabase SQL
editor):

```sql
select public.make_head_contractor('jo@builder.example', p_company_name => 'Jo Builders');
```

To hand them one of the sample builders instead, pass `p_existing_company => '<its id>'`.

## Changing the database

A **migration** is a SQL file that changes the database. Never edit one that has already
been applied; add a new one.

```bash
npx supabase migration new <name>   # create an empty migration file
npx supabase migration up           # apply new migrations to your local database
```

Then run the database tests.

`npx supabase db reset` rebuilds the local database from the migrations.
**It deletes all local data, including your accounts.**

### Applying to the cloud database

The cloud project is **production**. The first time, connect with `npx supabase login`
and `npx supabase link`.

```bash
npx supabase migration list --remote       # what is applied in the cloud?
npx supabase db push --remote --dry-run    # what would be sent? (changes nothing)
npx supabase db push --remote              # apply it
```

Read the dry run before the last command.

## Project layout

```text
app/          pages and routes (a folder is usually part of the URL)
components/   reusable pieces of the screen
lib/          data loading, Server Actions and helpers
types/        shared TypeScript types
supabase/     migrations, sample data and database tests
proxy.ts      keeps the login session fresh and redirects signed-out visitors
```
