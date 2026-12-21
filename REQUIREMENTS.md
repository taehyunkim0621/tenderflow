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
