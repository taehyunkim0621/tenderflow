# Proposal

Status: **agreed.** Steps 1 to 4 of the build order are released.
Step 5 is built, not yet released.

## The problem

To bid, a head contractor assembles a proposal from their price, company details, past work,
certificates and the client's forms. TenderFlow holds much of this. This feature puts the chosen
parts into one styled PDF, ready to send. It does not send it.

## The proposal page

One page per tender, reached from **Your bid**. Choices are saved, so the PDF can be created again
after a change.

1. **Client:** name, contact person, address.
2. **Template:** Classic, Compact or Formal. The same information, laid out differently. The
   database stores only which was picked; the layouts are settings in the code.
3. **Sections:** which to include, and their order: cover letter, price, team, past projects,
   approach, proposed subcontractors, insurances and licences. The cover page is always first.
4. **People:** from key people.
5. **Past projects:** from the company's list.
6. **Certificates:** from company documents.
7. **Files for this bid:** what the client asks for that is not held elsewhere, such as the
   program or a signed form. A line can be added before its file exists, and then shows as
   missing. This is the checklist.
8. **Options:** date, days the price stays valid (90), show subcontractor values (off).
9. **Written text:** cover letter and approach, typed by the user. Notes about the job.

**Price, inclusions and exclusions are not edited here.** They come from the bid page.

Before creating, it warns about: no margin set, packages with no quote, unconfirmed prices,
missing files, certificates that expire before the price does, and files that cannot be combined.

## Data model

```text
Organisation ──< Past project
Company profile: + logo, colour

Tender ──0..1── Proposal ──< Proposal file (a checklist line, file optional)
                Proposal >──< Key person
                Proposal >──< Past project
                Proposal >──< Company document
```

**Past project:** name (required), client, location, value, year completed, description.

**Proposal:** client details, template, ordered sections, date, validity days, show values,
cover letter, approach, job notes.

The three `>──<` links are **join tables**: one proposal includes many people, and one person
appears in many proposals.

**The client is stored on the proposal, not the project.** Subcontractors can see projects, and
must not learn these details from them.

## Rules

- Only the tender's own company can read or change a proposal and its files. Any member can.
- Only for a published tender that is not cancelled, the same as a bid.
- A company document chosen in a proposal cannot be removed. If it has been renewed since, the
  page says so and offers the newer one.
- Removing a person or past project also removes it from proposals.
- PDF, PNG and JPEG go into the combined file. Word and Excel are offered as separate downloads.
- A protected or damaged PDF is reported by name and **never forced open**: forcing gave a blank
  page with no error in testing.
- Subcontractor names come from the chosen quotes. Values are included only if ticked, with a
  warning that the client can then work out the margin.
- The PDF is put together in the browser.

## How the page behaves

- The **Sections** list decides what is in the PDF. Ticking a person, project or certificate
  switches its section on. A card whose section is off says so.
- A new proposal leaves out the team, experience or insurances section if there is nothing to tick.
- The checks update as the user types and ticks, and turn green when all pass. Quoting still
  being open is a note, not a check.
- Files can be reordered. They go at the end of the PDF.
- The PDF prints the saved proposal, so **Create PDF** waits while there are unsaved changes.

## Attachments

Ticked certificates come first (even if the insurances section is unticked), then the proposal's
files in their order. PDFs and pictures are joined on. Each attached page is fitted onto A4
and given the same footer and page numbering,
and the first page of each gets a heading in the brand colour. Word and Excel files, and protected PDFs,
cannot be: the page names them after creating the PDF so they are sent separately. A line with no
file is left out. If a download fails, no PDF is made.

## Build order

0. **Test** making a styled page and joining it to uploaded files in a browser, including on a
   phone. Choose the PDF library from the result.
1. Past projects, logo and colour on the Company page.
2. The proposal page and saved choices.
3. Files for this bid.
4. Create the PDF with one template.
5. More templates.

## Not in this feature

AI drafting (a later feature that fills the written text), filling in a client's form inside
TenderFlow, converting Word or Excel, photos of past projects, digital signatures and sending
the bid.

## Step 0 result

Tested in headless Chromium, outside the app. **It works:** `@react-pdf/renderer` makes the styled
pages and `pdf-lib` joins the uploaded files to them, in the browser.

- A font file must be included. The built-in PDF fonts silently garbled names such as "Nguyễn".
- With line spacing set on the whole page, the footer disappeared. Set it on the text.
- 5 styled and 22 attached pages took under 2 seconds with the processor slowed 6 times.
- The code is about 670 KB compressed, plus 800 KB of fonts. Load it only when creating a PDF.

## Not yet known

- Whether it builds inside Next.js. A simple bundle failed until it was built as a module.
- Whether it works on a real phone.
- Whether real certificates are often protected.

## Decided

- No copy of each created PDF is kept, at first.
- The checklist is the "Files for this bid" lines only, not every client requirement.
- The user types the written text. AI drafting comes later and fills the same boxes.
