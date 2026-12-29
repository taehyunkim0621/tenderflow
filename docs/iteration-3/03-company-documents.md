# Company profile and documents

Status: **agreed.** Built, except the local sample data.

## The problem

Clients ask for the same things with most bids: company details, key people, insurances and
licences. A head contractor should enter them once and reuse them. This feature only stores them.
Putting them into a submission is the next feature.

The fields come from one real request (Kowanyama Aboriginal Shire Council, KASC-2022-004,
Schedules B and D). It is one small public job, so expect to add to them.

## Data model

```text
Organisation (head contractor)
  ├── 0..1  Company profile
  ├── many  Key person
  └── many  Company document  ── may replace one older Company document
```

**Company profile** (all optional): ABN, ACN, address, phone, email, directors, authorised
signatory. The business name stays on Organisation.

**Key person:** name and position (required), qualifications and experience (optional). Not the
same as a Contact, who is someone to ring about a tender.

**Company document**

| Field | Required | Note |
|---|---|---|
| Type | yes | from the list below |
| Name | yes | filled from the type, editable |
| File | yes | same upload rules and checks as tender documents |
| Policy or licence number | no | |
| Insurer | no | insurances only |
| Name insured | no | insurances only |
| Sum insured | no | insurances only |
| Expiry date | no | |

Types: public liability, workers' compensation, contract works, motor vehicle, builder's licence,
safety management plan, other.

## Rules

- Only the company that owns them can read the profile, people, documents and files.
  Subcontractors never can.
- Any member of the company can add, change and remove them.
- ABN and ACN must pass their check digits, in the form and in the database. This
  does not show the number exists.
- The profile is its own table, so these details are not shown wherever the company name is.
- **Renewing adds a new document** that points to the one it replaces. The old one is kept, so an
  earlier bid can still be explained.
- A document is **expired** after its expiry date and **expiring soon** in the 30 days before it
  (Melbourne dates). With no expiry date it is simply current.
- A document added by mistake can be removed. Once submission packs exist, one used in a pack
  cannot.

## Screens

One page, **Company**, in the head contractor portal:

- **Profile:** a form.
- **Key people:** one folded row each; open it to edit or remove.
- **Documents:** one **Add document** button at the top, then one folded row per document with its
  status, expired ones first. Open a row for the file, Renew, Remove and older versions.
- Suggested types with nothing in them are listed under the button as "Not added yet". These are
  prompts, not records, and none is compulsory.

## Sample data (local only)

A fictional builder for development and demos, never sent to production:

| Document | State it shows |
|---|---|
| Public liability | current |
| Workers' compensation | expiring soon |
| Contract works | expired |
| Motor vehicle | renewed, old one kept |
| Builder's licence | no insurer or sum insured |

Plus a profile and three key people. Sample files are stamped **SAMPLE - NOT A REAL
CERTIFICATE**, with fictional insurers and numbers.

## Not in this feature

Plant and equipment, past projects, expiry emails, submission checklists, combined PDFs and AI.

## To decide

1. Should the type list be fixed, with "other" plus a name for anything else? (Suggested: yes.)
2. Is 30 days the right warning period?
