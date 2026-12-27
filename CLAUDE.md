# CLAUDE.md

## Project

This repository contains **TenderFlow**, a construction tender management platform for head contractors and subcontractors.

The first iteration focuses primarily on the **subcontractor workflow**.

Read `REQUIREMENTS.md` before making product or architecture decisions.

---

## Primary Development Goal

Build TenderFlow while also helping the developer learn:

- React
- Next.js
- TypeScript
- web application architecture
- database/domain modelling
- full-stack development

This is both a software project and a learning project.

Do not optimise only for completing code quickly.

The developer should understand what is being built and why.

---

## Teaching Style

The developer is learning React and Next.js.

When introducing new code, syntax, patterns, libraries, or architecture:

1. Explain the idea in simple language.
2. Explain why it is needed in TenderFlow.
3. Show the relevant code.
4. Explain important syntax in the code.
5. Explain how the code connects to the rest of the application.

Use plain English.

Avoid unnecessarily academic or abstract explanations.

Do not assume the developer understands framework-specific terminology.

When using a new term, explain it briefly.

For example, instead of:

> We will leverage server-side composition with colocated data access and domain-oriented abstractions.

Prefer:

> This page can load the tender directly on the server. That means the browser does not need to make a second request after the page loads. We will keep the database query close to the page for now because the application is still small.

---

## Explain Syntax

When writing React, Next.js, or TypeScript code, explain unfamiliar syntax.

Examples include:

- `export default`
- `import`
- arrow functions
- destructuring
- props
- `{children}`
- JSX
- conditional rendering
- `.map()`
- `async` / `await`
- TypeScript interfaces/types
- union types
- generics
- optional properties
- `"use client"`
- React hooks such as `useState` and `useEffect`
- server components
- client components
- route parameters such as `[tenderId]`

Do not explain every basic character on every occasion.

Focus on syntax that is new, important, or easy to misunderstand.

When useful, explain code line-by-line or block-by-block.

---

## Explain Architectural Decisions

Do not silently introduce architecture.

Before or while making an important architectural choice, explain:

- what problem it solves
- why this option was chosen
- what simpler alternatives exist
- what trade-offs it introduces
- whether the decision is easy or difficult to change later

Examples:

- why `Project` and `Tender` are separate entities
- why `TradePackage` should be its own entity
- why a component belongs in `components/`
- why code belongs in `lib/`
- why something should be a server component or client component
- why a database table needs a join table
- why a many-to-many relationship exists
- why authentication is implemented in a particular way
- why a route is structured in a particular way

Prefer the simplest architecture that still models the domain correctly.

Do not introduce enterprise patterns merely because they are common in large systems.

---

## Ask: "Do We Need This Yet?"

Avoid unnecessary complexity.

Before adding:

- a new dependency
- a new abstraction
- a service layer
- a repository layer
- global state management
- caching infrastructure
- event systems
- queues
- microservices
- complex design patterns

consider whether TenderFlow actually needs it now.

If not, use the simpler approach and explain that the system can be refactored later.

---

## Current Scope

Iteration 1 (the subcontractor workflow below) is built.

Iteration 2 is the head contractor portal, built one feature at a time. Its scope, order and open
decisions are in section 20 of `REQUIREMENTS.md`.

Iteration 1 workflow:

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

The data model should support future head-contractor features, but do not implement them unless requested.

See `REQUIREMENTS.md` for full scope.

---

## Technology Direction

The application uses Next.js with:

- React
- TypeScript
- App Router
- Tailwind CSS

Do not replace the core stack without discussing the reason first.

Database, ORM, authentication, and other major dependencies should be selected deliberately rather than added automatically.

When recommending a library, explain:

1. what problem it solves
2. why we need it
3. alternatives
4. why the recommendation fits this project

---

## Next.js Structure

Prefer a clear structure such as:

```text
src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   ├── tenders/
│   ├── projects/
│   └── my-tenders/
│
├── components/
├── lib/
├── types/
└── ...
```

### `app/`

Use `app/` primarily for:

- routes
- pages
- layouts
- route-specific loading/error UI
- API route handlers when appropriate

Remember that folders inside the App Router usually represent URL segments.

Example:

```text
src/app/tenders/page.tsx
```

maps to:

```text
/tenders
```

and:

```text
src/app/tenders/[tenderId]/page.tsx
```

maps to dynamic URLs such as:

```text
/tenders/123
```

### `components/`

Use for reusable UI components.

Examples:

- `TenderCard`
- `TenderTable`
- `StatusBadge`
- `DocumentList`
- `FilterBar`

Do not create a component merely to make a file smaller.

Create a component when a UI concept is reusable, meaningful, or easier to understand separately.

### `lib/`

Use for non-UI application logic.

Examples:

- database access
- authentication helpers
- formatting functions
- validation
- domain utilities

### `types/`

Use for shared TypeScript types when they are genuinely shared.

Do not create unnecessary global types if a type is only used by one small component.

---

## React Guidance

Prefer standard React patterns.

### Components

Use function components.

Example:

```tsx
type TenderCardProps = {
  title: string;
  contractor: string;
};

export function TenderCard({
  title,
  contractor,
}: TenderCardProps) {
  return (
    <article>
      <h2>{title}</h2>
      <p>{contractor}</p>
    </article>
  );
}
```

When introducing code like this, explain:

- `TenderCardProps` describes the values the component accepts.
- `title` and `contractor` are props.
- destructuring pulls those props out of the object.
- JSX is the HTML-like syntax returned by the React component.

### State

Only use React state when the browser needs to remember changing UI information.

Examples:

- whether a dropdown is open
- selected filter
- text entered into a search box

Do not put server/database state into `useState` without a reason.

### Effects

Do not default to `useEffect`.

Before using `useEffect`, explain why it is necessary.

Prefer normal rendering, event handlers, server-side data loading, or derived values when they solve the problem more simply.

---

## Server and Client Components

Next.js App Router components are server components by default.

Do not add `"use client"` automatically.

Use a client component when browser interactivity is required, such as:

- `useState`
- click-driven local UI state
- browser APIs
- interactive forms that require client-side state

When adding `"use client"`, explain why the component must run in the browser.

When possible, keep data-fetching pages as server components and isolate interactive pieces into smaller client components.

---

## Domain Modelling Rules

Do not treat every screen as a database table.

Model real business concepts.

Important current concepts include:

- User
- Organisation
- Project
- Tender
- TradePackage
- TenderInvitation
- TenderInterest
- WatchlistItem
- Quote
- Document
- DocumentRevision
- Contact

Before creating the database schema:

1. define what each entity represents
2. identify relationships
3. identify one-to-one, one-to-many, and many-to-many relationships
4. decide which data belongs to which entity
5. discuss important constraints

Explain relationship decisions simply.

Example:

> A Tender belongs to a Project because the project is the actual construction job, while the tender is one head contractor's opportunity related to that project.

Do not combine entities only to reduce the number of tables if they represent different real concepts.

---

## Database Work

Before writing migrations or ORM models:

- agree on the ERD/domain model
- explain primary keys
- explain foreign keys
- explain optional vs required relationships
- explain uniqueness constraints
- explain join tables when used

Use realistic construction examples when explaining relationships.

Example:

```text
Organisation: ABC Electrical
        ↓
TenderInterest
        ↓
TradePackage: Electrical
        ↓
Tender: Docklands Tower - Builder A
```

Prefer understandable schema names over clever abbreviations.

---

## Seed Data

Use realistic but fictional Australian construction data.

Examples may include:

- commercial buildings
- apartment developments
- schools
- hospitals
- warehouses
- civil works

Use fictional company names where practical.

Seed data should exercise important states:

- open tender
- tender closing soon
- invited subcontractor
- saved tender
- interested
- quoting
- quoted
- not quoting
- document with multiple revisions

This makes development and testing easier.

---

## UI Development

Prioritise function and clarity before visual polish.

When building a screen:

1. identify what the user is trying to do
2. identify the data required
3. build the basic structure
4. make the interaction work
5. polish styling afterwards

Avoid spending excessive time matching EstimateOne pixel-for-pixel.

TenderFlow should be inspired by construction tender workflows, not visually cloned.

---

## Code Changes

Before making a significant change, briefly state:

- what is changing
- why
- which files are involved

After the change, explain:

- how the feature works
- important syntax
- how data flows through the relevant files
- what the developer should understand from the implementation

For small obvious changes, keep the explanation short.

---

## Avoid Large Unexplained Code Dumps

Do not provide hundreds of lines of code with little explanation.

Prefer small, understandable steps.

For a larger feature:

1. explain the feature
2. show the relevant file structure
3. implement one logical piece
4. explain it
5. continue to the next piece

The developer should be able to follow the implementation rather than merely copy it.

---

## Error Explanations

When an error occurs:

1. explain what the error message means in plain language
2. identify the likely cause
3. show how to verify the cause
4. fix it
5. explain why the fix works

Do not only provide a command without explaining it.

---

## Commands

When giving terminal commands, explain destructive or unusual commands before asking the developer to run them.

Do not delete files, reset Git history, drop databases, or overwrite configuration without clearly warning about the effect.

Prefer commands that are easy to reverse.

---

## Git

Keep commits focused and understandable.

Suggested commit style:

```text
feat: add tender noticeboard
feat: add trade package model
fix: handle missing closing date
docs: document tender domain model
refactor: extract tender status badge
```

Do not commit secrets, credentials, environment files, or private keys.

---

## Security

Use normal secure-development practices from the beginning.

At minimum:

- never commit secrets
- validate server-side input
- enforce authorisation on the server
- do not rely only on hidden UI elements for access control
- avoid exposing private tender documents accidentally
- treat uploaded files and external input as untrusted
- use parameterised/ORM database queries rather than string-built SQL
- store passwords only through an established authentication system

Explain security decisions when they affect architecture.

---

## Scope Control

Do not implement future-scope functionality simply because the data model could support it.

Unless explicitly requested, avoid building:

- tender awarding
- scheduling
- project planning
- invoicing
- chat
- billing
- AI features
- advanced analytics
- full estimating

unless explicitly requested.

---

## Decision Priority

When choosing between approaches, use this priority:

1. Correct domain model
2. Easy for the developer to understand
3. Simple implementation
4. Maintainability
5. Good user experience
6. Performance optimisation

Do not optimise prematurely.

---

## Communication Style

Keep explanations straightforward and conversational.

Use short examples and diagrams when they help.

Prefer:

```text
Project
  ↓
Tender
  ↓
Trade Package
```

over long theoretical descriptions.

When there are multiple reasonable approaches, recommend one and briefly explain why rather than overwhelming the developer with every possible option.

The aim is not only to produce working TenderFlow code.

The developer should finish the project with a much better understanding of React, Next.js, TypeScript, databases, and application architecture.
