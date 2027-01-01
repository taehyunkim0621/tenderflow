# TenderFlow Requirements

## 1. Product Overview

TenderFlow is a construction tender management platform for head contractors and subcontractors.

The first iteration focuses mainly on the subcontractor experience:

- discovering tenders
- reviewing project and package information
- viewing and downloading documents
- showing interest
- responding to invitations
- tracking quoting progress

The system should still be designed so that head-contractor functionality can be added later without requiring a major redesign.

TenderFlow is inspired by real construction tender platforms such as EstimateOne, but it is not intended to be a direct copy.

---

## 2. Iteration 1 Goal

The goal of Iteration 1 is to build a complete, realistic subcontractor tender workflow.

A subcontractor should be able to:

1. Log in.
2. Browse available tenders.
3. Search, filter, and sort tenders.
4. Open a tender and understand the project.
5. View the trade packages available for that tender.
6. View and download tender documents.
7. Save a tender or show interest.
8. See whether they were directly invited by a head contractor.
9. Track whether they are interested, quoting, quoted, or not quoting.
10. See all tenders they are following in a "My Tenders" area.

---

## 3. User Types

### 3.1 Subcontractor

The subcontractor is the primary user for Iteration 1.

A subcontractor user belongs to a subcontractor organisation.

Subcontractors can:

- browse tenders
- search/filter tenders
- view project and tender details
- view trade packages
- access documents
- save/watch tenders
- show interest
- respond to invitations
- update quoting status
- optionally record quote information
- manage tenders they are following

### 3.2 Head Contractor

Head-contractor users and organisations should exist in the data model from the beginning.

Most head-contractor functionality is out of scope for Iteration 1.

For this iteration, head-contractor data may be created through seed/mock data.

Head contractors will later be able to:

- create projects
- create tenders
- create trade packages
- upload documents
- invite subcontractors
- receive quotes
- compare quotes
- award packages

---

## 4. Authentication and Organisations

### Iteration 1 Authentication

Iteration 1 should use a simple authentication system.

Required:

- users can sign up with email and password
- users can log in and log out
- authenticated users receive a secure session
- a user belongs to an organisation
- an organisation has a type:
  - `HEAD_CONTRACTOR`
  - `SUBCONTRACTOR`
- access to features should depend on organisation/user role
- Iteration 1 should primarily implement the subcontractor interface

The authentication system may be implemented using Supabase Auth.

When using Supabase Auth:

- Supabase handles credential verification and session creation
- authenticated users receive an access token/session
- the access token identifies the signed-in user
- server-side authorisation and/or PostgreSQL Row Level Security must still control what data the user can access
- browser-side UI checks must never be treated as the only security control

### Initial Roles

Keep roles simple initially.

Possible roles:

- `ADMIN`
- `MEMBER`

More complex permissions can be added later if required.

### OAuth — Future Iteration

OAuth login is not required for Iteration 1.

A later iteration may add providers such as:

- Google
- Microsoft

OAuth should still result in the user receiving the same TenderFlow/Supabase authenticated session used by the rest of the application.

OAuth should only be introduced when there is a clear benefit, rather than adding it simply because it is available.

### Enterprise SSO — Future Scope

Enterprise Single Sign-On (SSO) is out of scope for Iteration 1.

A future enterprise version of TenderFlow may support organisation-managed login through identity providers such as:

- Microsoft Entra ID
- Okta
- other SAML or OpenID Connect identity providers

Example future flow:

```text
Employee
  ↓
TenderFlow
  ↓
Company Identity Provider
  ↓
Authentication succeeds
  ↓
TenderFlow session created
```

Enterprise SSO may later require additional concepts such as:

- organisation identity-provider configuration
- verified company domains
- SAML or OpenID Connect configuration
- role mapping
- user provisioning

Do not implement these features during Iteration 1 unless explicitly requested.

---

## 5. Tender Noticeboard

The noticeboard is the main tender discovery page for subcontractors.

### Tender List

Each tender result should display useful summary information such as:

- project name
- head contractor
- location
- project type/category
- estimated project value or value range
- tender closing date
- tender status
- relevant trade packages
- whether the subcontractor was directly invited
- whether the tender is already saved/interested/quoting

### Search

Users should be able to search by:

- project name
- tender name
- head contractor name

### Filters

Initial filters should include:

- location
- project/category type
- trade/package
- tender status
- closing date
- estimated project value

### Sorting

Initial sorting options:

- newest
- closing soon
- project value

---

## 6. Project and Tender Model

A project and a tender are not necessarily the same thing.

A useful conceptual model is:

```text
Project
  └── Tender
       └── Trade Packages
```

A construction project may have multiple head contractors tendering for the same project.

Therefore:

- `Project` represents the underlying construction project.
- `Tender` represents a head contractor's tender opportunity for that project.
- `TradePackage` represents a specific scope of work within that tender.

Example:

```text
Project: Melbourne Apartment Development

Tender:
  Head Contractor: Example Construction Pty Ltd

Trade Packages:
  - Electrical
  - Plumbing
  - Concrete
  - Carpentry
  - HVAC
```

The data model should preserve this distinction.

---

## 7. Tender Detail Page

A subcontractor should be able to open a tender and view:

- project name
- project description
- location
- project category/type
- estimated value
- head contractor
- tender status
- tender opening date
- tender closing date
- important dates
- contact information
- trade packages
- documents
- invitation status
- subcontractor's current tracking/quoting status

---

## 8. Trade Packages

Trade packages represent specific scopes of work that subcontractors can quote.

Examples:

- Electrical
- Plumbing
- Concrete
- Carpentry
- HVAC
- Painting
- Roofing

Each package should support:

- package name
- description
- trade/category
- quote due date
- package status
- associated documents
- relevant contact
- subcontractor interest/quoting status

A subcontractor may be interested in one package without being interested in every package in the tender.

---

## 9. Documents

Tender and package documents should be available to subcontractors.

Initial document functionality:

- list documents
- display document name
- display document type/category
- display revision number
- display uploaded/updated date
- view/download document
- indicate when a newer revision exists

Example:

```text
Architectural Drawing
Drawing: A101
Revision: C
Updated: 18 Dec 2026
[View] [Download]
```

Possible document categories:

- drawings
- specifications
- schedules
- addenda
- scope of works
- tender forms
- other

Document revision history should be represented in the data model even if the first UI is simple.

---

## 10. Tender Interest and Quoting Workflow

Subcontractors should be able to track their progress for a tender/package.

Initial statuses:

```text
NOT_REVIEWED
INTERESTED
QUOTING
QUOTED
NOT_QUOTING
```

Possible workflow:

```text
Not Reviewed
    ↓
Interested
    ↓
Quoting
    ↓
Quoted
```

The user should also be able to choose:

```text
Not Quoting
```

Possible reasons:

- too busy
- outside service area
- not our trade
- insufficient time
- project not suitable
- other

A reason should be optional.

---

## 11. Watchlist / Saved Tenders

Subcontractors should be able to save a tender without formally indicating that they intend to quote.

Requirements:

- save/watch tender
- remove from watchlist
- view saved tenders

"Saved" and "Interested" should remain separate concepts.

---

## 12. Invitations / RFQs

TenderFlow should distinguish between:

1. a tender found by the subcontractor on the noticeboard
2. a tender/package directly sent to the subcontractor by a head contractor

A direct invitation may be represented as an RFQ (Request for Quote).

The UI should show the source clearly, for example:

```text
Noticeboard
```

or:

```text
Invited by Example Construction
```

Subcontractors should be able to:

- view invitations
- accept/show interest
- decline/not quote
- move an accepted invitation into their quoting workflow

---

## 13. My Tenders

Subcontractors need a central area for tenders they are actively tracking.

Possible summary:

```text
Interested       7
Quoting          3
Quoted           5
Not Quoting      2
Closed           4
```

Possible table:

```text
Project             Head Contractor   Package       Due        Status
Docklands Tower     Example Build     Electrical    23 Dec     Quoting
School Upgrade      Example Group     Electrical    8 Jan      Interested
Hospital Expansion  Example Constr.   Electrical    14 Jan     Quoted
```

Users should be able to filter this view by status.

---

## 14. Quote Tracking

TenderFlow Iteration 1 is not a full estimating system.

The application should primarily track whether a quote is being prepared or has been submitted.

Initial quote fields may include:

- status
- quote amount (optional)
- internal notes (optional)
- attachment (optional)
- submitted date/time (optional)

Possible statuses:

- `DRAFT`
- `SUBMITTED`
- `WITHDRAWN`

A full estimating/bill-of-quantities system is out of scope.

---

## 15. Suggested Core Entities

The initial domain model should consider at least:

```text
User
Organisation
Project
Tender
TradePackage
TenderInvitation
TenderInterest
WatchlistItem
Quote
Document
DocumentRevision
Contact
```

These are initial concepts, not a final database schema.

Relationships should be discussed and designed before database implementation.

---

## 16. Out of Scope for Iteration 1

Do not implement these unless explicitly requested:

- full head-contractor portal
- head-contractor tender creation workflow
- subcontractor directory/search for head contractors
- bulk subcontractor invitations
- advanced RFQ management
- quote comparison
- tender awarding
- construction scheduling
- project planning
- procurement management
- invoicing/payments
- chat/messaging
- subscriptions/billing
- AI features
- advanced analytics
- production-ready notification/email system
- OAuth login providers
- enterprise SSO
- SAML/OIDC organisation configuration
- full estimating system

These may be considered for later iterations.

---

## 17. Future Head-Contractor Workflow

The architecture should make this future workflow possible:

```text
Head Contractor
      ↓
Create Project
      ↓
Create Tender
      ↓
Create Trade Packages
      ↓
Upload Documents
      ↓
Invite Subcontractors
      ↓
Receive Quotes
      ↓
Compare Coverage / Quotes
      ↓
Award Package
```

This future workflow should influence the domain model, but should not expand Iteration 1 unnecessarily.

---

## 18. Iteration 1 User Journey

The main user journey is:

```text
Login
  ↓
Tender Noticeboard
  ↓
Search / Filter
  ↓
Tender Detail
  ↓
Trade Package
  ↓
Documents
  ↓
Save / Show Interest / Respond to Invitation
  ↓
My Tenders
  ↓
Interested → Quoting → Quoted
                     ↘ Not Quoting
```

A successful Iteration 1 should make this entire journey usable.

---

## 19. Development Approach

Before building substantial UI:

1. Understand the domain.
2. Define entities.
3. Map entity relationships.
4. Create an ERD.
5. Design the database schema.
6. Add representative seed data.
7. Build features against that model.

Avoid creating UI components around an unclear data model.

The project should favour understandable, maintainable code over premature complexity.

---

## 20. Iteration 2: Head Contractor Portal

Status: agreed scope. Detailed requirements are written one feature at a time, just before that
feature is built. Sections 2 and 16 describe Iteration 1; where they differ, this section applies.

### 20.1 Objective

Head contractors can create tenders, invite subcontractors, distribute documents, collect quotes
and review prices before submitting their own bid to the client.

EstimateOne's builder workflow is a functional reference. TenderFlow keeps its own design.

### 20.2 Functional requirements

1. **Authentication and authorisation:** head contractor registration and login, role-specific
   navigation and pages, organisation-level access enforced by RLS and on the server.
2. **Projects and tenders:** create a project or attach a tender to an existing one; create, edit,
   publish, close and cancel tenders; manage project information, estimated budget, location and
   deadlines; a dashboard of the organisation's own tenders. Several head contractors may tender
   for the same project.
3. **Trade packages:** create and edit packages in a tender, with scope of works, trade category
   and quote deadline, each managed independently.
4. **Documents:** upload to private storage; publish new revisions and keep the history; assign one
   document to several packages (many-to-many) with a simple interface; subcontractors see only
   documents they are authorised to see.
5. **Invitations:** browse and search registered subcontractors; invite one or many to a package;
   view and manage sent invitations; no duplicates.
6. **Responses:** view responses by package (invited, interested, quoting, quoted, not quoting)
   and decline reasons; basic quote coverage per package.
7. **Quotes:** view submitted quotes and attachments; compare prices within a package; view
   submission and revision history; competitors never see each other's quotes. A quote is a
   price submission, not an awarded contract.
8. **Addenda:** a formal addendum with a description and new or revised documents, the affected
   packages, a history, and in-app notifications to affected subcontractors.

### 20.3 Out of scope

Procurement-phase management, binding subcontractor selection and contract awarding, submitting
bids to clients, contract management, invoicing and payments, AI quote analysis, advanced CRM or
supplier management, and integrations with external construction platforms.

### 20.4 Feature order

Each step is small, usable on its own, and tested before the next one starts.

1. Head contractor accounts: manual approval, role-based navigation and guards, team page.
   Detail: `docs/iteration-2/01-head-contractor-accounts.md`.
2. Draft tenders: projects, tenders, trade packages and the dashboard.
   Detail: `docs/iteration-2/02-draft-tenders.md`.
3. Tender lifecycle: publish, edit after publishing, close, cancel.
   Detail: `docs/iteration-2/03-tender-lifecycle.md`.
4. Documents: upload, revisions, assignment to packages.
   Detail: `docs/iteration-2/04-documents.md`.
5. Subcontractor profiles, directory and invitations.
   Detail: `docs/iteration-2/05-directory-and-invitations.md`.
6. Responses and quote coverage.
   Detail: `docs/iteration-2/06-responses.md`.
7. Quote review and comparison, including quote attachments from subcontractors.
   Detail: `docs/iteration-2/07-quote-review.md`.
8. Addenda and notifications.
   Detail: `docs/iteration-2/08-addenda-and-notifications.md`.

### 20.5 Decisions

- Head contractors are approved by hand by the TenderFlow owner. Self-registration and email
  confirmation come later.

#### Open decisions

Settle each one before the feature shown in brackets.

- **Who edits a shared project?** Its information is shown on every head contractor's tender.
  Is the estimated budget public project information or private to one tender? (2)
- **What happens to quotes and drafts when a tender is closed early or cancelled?** (3)
- **Who may see a tender's documents?** Every signed-in subcontractor (today), or invited ones
  only for some tenders. (4)
- **What can a head contractor learn about a subcontractor?** The directory needs trades and
  service areas, which organisations do not store yet. (5)
- **Do head contractors see the responses of subcontractors they did not invite?** (6)
- **When are quotes visible:** on submission, or only after the due time? Are amounts excluding
  GST? Must a quote have an amount or an attachment? (7)

### 20.6 Constraints carried over from Iteration 1

- Internal quote notes and draft quotes must never be readable by a head contractor. Today the
  notes are a column on `quotes`, so move them or expose quotes through a restricted function.
- `documents.trade_package_id` allows one package only. Many-to-many needs a join table and a
  migration of existing rows.
- A user can ask Storage for a long-lived link to any document they can read.
- Uploaded file paths must be tied to their own tender.
- RLS hides subcontractors from head contractors, so inviting them needs a deliberate rule.
- Team functions and page guards currently allow subcontractor organisations only.

---

## 21. Iteration 3: from quotes to outcome

Status: **released.** Features 1 to 8 are live, as are questions and answers.
The head contractor is always bidding to a client. Where this differs from sections 16 and 20.3, this section applies.

### 21.1 Objective

A head contractor can choose the quotes behind their bid, price it, gather the documents the
client asks for, record whether they won, and tell subcontractors the result. They also keep a
private record of the companies they work with.

### 21.2 The workflow

```text
Tender closes (automatically, at its closing time)
  -> Select a preferred quote for each package     private
  -> Add own costs and margin, export the summary  private
  -> Gather the documents the client asks for      private
  -> Submit the bid to the client                  outside TenderFlow
  -> Record the outcome: won or lost
  -> If won: award each package                    subcontractors are told
```

**Selecting is not awarding.** Before the client decides, a head contractor has no work to give.
A selected quote is only the price used in the bid, and can be changed. Awarding happens after
winning.

### 21.3 Features, in order

1. **Quote selection.** One preferred quote per package, with a private reason. Show which
   packages are still uncovered, and the total. Warn if the selected quote is later revised or
   withdrawn, or an addendum is issued after it.
   Detail: `docs/iteration-3/01-quote-selection.md`.
2. **Bid summary.** The selected quotes, the head contractor's own costs and margin, exclusions
   and notes. Printable client and internal pages. No AI: it is a calculation and a template.
   Detail: `docs/iteration-3/02-bid-summary.md`.
3. **Company profile and documents.** Company details, key people, insurances and licences,
   entered once and reused. Detail: `docs/iteration-3/03-company-documents.md`.
4. **Proposal.** Choose a template, sections, people, past projects and certificates, add
   the files the client asks for, and create one PDF. No AI.
   Detail: `docs/iteration-3/04-proposal.md`.
5. **Outcome and award.** Record won or lost. If won, award packages one at a time; if lost,
   optionally tell the companies that quoted. A quote older than an addendum must be accepted by
   the company before the award stands. Nobody sees anyone else's name or price.
   Detail: `docs/iteration-3/05-outcome-and-award.md`.
6. **Subcontractor records.** On each company: profile and contacts, history with us
   (invitations, responses, quotes, awards), and private notes and ratings.
7. **Email.** Invitations, addenda, outcomes, and email confirmation.
   Detail: `docs/iteration-3/07-email.md` (step 1), `07b-invitation-email.md` (step 2), `07c-email-confirmation.md` (step 3), `07d-password-reset.md` (added after).
8. **OAuth.** Google sign-in.
   Detail: `docs/iteration-3/11-google-sign-in.md`.

### 21.4 Later, only if needed

- **AI summary of quote attachments:** pull out inclusions and exclusions to help compare quotes.
  A person checks the result. It would send confidential quotes to an outside AI provider.
- **AI help with proposals:** read the client's request, suggest the checklist and draft text
  from stored company data. A person checks everything.
- **Outside lookups, after email:** confirm an ABN and business name against the Australian
  Business Register, and suggest addresses as they are typed. Both rely on an outside service.
- **Virus scanning** of uploaded files, before real companies share files.
  Detail: `docs/iteration-3/10-virus-scanning.md`.
- **Questions and answers** (released): subcontractors ask about a tender; answers can go to
  everyone. Detail: `docs/iteration-3/09-questions-and-answers.md`.

### 21.5 Still out of scope

Contracts, variations, progress claims, invoicing, payments, project scheduling, and submitting
the bid to the client from inside TenderFlow.

### 21.6 Constraints

- Selections, bid figures, company details and documents, notes and ratings are never readable
  by subcontractors, enforced by the database.
- History is worked out from existing records, not copied into new ones.
- A subcontractor learns only their own result.

### 21.7 Open decisions

| Decision | Recommendation |
|---|---|
| Who can award? | Admins (agreed) |
| Are unsuccessful companies told when the bid is lost? | Only if the builder chooses to (agreed) |
| Can a subcontractor decline an award? | Only one based on a quote older than an addendum (agreed) |
