// DEVELOPMENT SEED (not a migration): sample documents with real (tiny) PDF files.
//
// Run by hand, from the project root, against the LOCAL stack:
//   SUPABASE_URL=http://127.0.0.1:54321 \
//   SUPABASE_SECRET_KEY=<the "SECRET_KEY" printed by `npx supabase start`> \
//   node supabase/dev-seed/documents.mjs
//
// What it does: for each document below it (1) builds a small PDF showing the title and revision,
// (2) uploads it to the private 'tender-documents' bucket, (3) adds the document and revision rows.
// Together that gives every state the screens need: a tender-wide document with three revisions
// (so "newer revision exists" shows), package-level documents, a single-revision document, and one
// document on a DRAFT tender that subcontractors must NOT see.
//
// Safe to run twice: files are overwritten with identical content and existing rows are left alone.
// It deletes nothing.
//
// SECURITY: the secret key bypasses every security rule, so it is read from the environment and
// never written into a file. This script refuses to run against anything but a local address
// unless you also set ALLOW_REMOTE_SEED=yes, because the linked cloud project is labelled production.

import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
if (!url || !secretKey) {
  console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY (see the top of this file).");
  process.exit(1);
}
const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);
if (!isLocal && process.env.ALLOW_REMOTE_SEED !== "yes") {
  console.error(`Refusing to seed ${url}: not a local address. (Set ALLOW_REMOTE_SEED=yes to override.)`);
  process.exit(1);
}

const BUCKET = "tender-documents";
const supabase = createClient(url, secretKey, { auth: { persistSession: false } });

// Catalogue ids from migration 2 (seed_catalogue).
const T1 = "30000000-0000-4000-8000-000000000001";
const T2 = "30000000-0000-4000-8000-000000000002"; // Docklands Tower
const T7 = "30000000-0000-4000-8000-000000000007"; // a DRAFT tender
const P1 = "40000000-0000-4000-8000-000000000001";
const P5 = "40000000-0000-4000-8000-000000000005"; // Docklands: Electrical Services
const P6 = "40000000-0000-4000-8000-000000000006"; // Docklands: HVAC Services
const P17 = "40000000-0000-4000-8000-000000000017"; // draft tender's package

// revisions: [label, uploadedAt, note?]; the LAST one is the current revision.
const documents = [
  { n: 1, tender: T2, title: "Architectural Drawing - Ground Floor Plan", number: "A101", category: "DRAWING",
    revisions: [
      ["A", "2026-11-24T09:00:00+11:00"],
      ["B", "2026-12-05T14:30:00+11:00", "Revised car park ramp"],
      ["C", "2026-12-18T16:00:00+11:00", "Updated fire stair location"],
    ] },
  { n: 2, tender: T2, title: "Tender Conditions and Form of Tender", category: "TENDER_FORM",
    revisions: [["A", "2026-11-24T09:00:00+11:00"]] },
  { n: 3, tender: T2, title: "Addendum 1 - Services Coordination", number: "ADD-01", category: "ADDENDUM",
    revisions: [["A", "2026-12-10T11:15:00+11:00", "Clarifies riser locations"]] },
  { n: 4, tender: T2, pkg: P5, title: "Electrical Services Specification", number: "E-SPEC", category: "SPECIFICATION",
    revisions: [
      ["A", "2026-11-24T09:00:00+11:00"],
      ["B", "2026-12-12T10:00:00+11:00", "Updated lighting control requirements"],
    ] },
  { n: 5, tender: T2, pkg: P5, title: "Fire Alarm Interface Schedule", category: "SCHEDULE",
    revisions: [["A", "2026-11-30T13:00:00+11:00"]] },
  { n: 6, tender: T2, pkg: P6, title: "Mechanical Services Scope of Works", category: "SCOPE_OF_WORKS",
    revisions: [["A", "2026-11-24T09:00:00+11:00"]] },
  { n: 7, tender: T1, title: "Site Plan", number: "S001", category: "DRAWING",
    revisions: [["A", "2026-11-20T09:00:00+11:00"]] },
  { n: 8, tender: T1, pkg: P1, title: "Electrical Layout - Base Build", number: "E-101", category: "DRAWING",
    revisions: [
      ["A", "2026-11-20T09:00:00+11:00"],
      ["B", "2026-12-08T15:45:00+11:00", "Added tenancy distribution boards"],
    ] },
  // On a DRAFT tender: row level security must hide this from subcontractors.
  { n: 9, tender: T7, pkg: P17, title: "Draft Bridge Pier Drawing (hidden)", category: "DRAWING",
    revisions: [["A", "2026-12-01T09:00:00+11:00"]] },
];

// A minimal one-page PDF with two lines of text. ASCII only. Offsets in the cross-reference
// table must be exact, so they are measured as the file is built.
function makePdf(title, subtitle) {
  const esc = (t) => t.replace(/[\\()]/g, "\\$&");
  const content = `BT /F1 22 Tf 72 720 Td (${esc(title)}) Tj 0 -34 Td /F1 14 Tf (${esc(subtitle)}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

const documentRows = [];
const revisionRows = [];
let revisionCounter = 0;

for (const doc of documents) {
  const documentId = `50000000-0000-4000-8000-${String(doc.n).padStart(12, "0")}`;
  documentRows.push({
    id: documentId,
    tender_id: doc.tender,
    title: doc.title,
    document_number: doc.number ?? null,
    category: doc.category,
  });

  for (const [index, [label, uploadedAt, note]] of doc.revisions.entries()) {
    revisionCounter += 1;
    const slug = (doc.number ?? doc.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const fileName = `${slug}-rev-${label.toLowerCase()}.pdf`;
    const storagePath = `${doc.tender}/${documentId}/${fileName}`;
    const bytes = makePdf(doc.title, `Revision ${label}  (TenderFlow sample file)`);

    // Upload the file FIRST, so a row never points at a file that is not there.
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, bytes, { contentType: "application/pdf", upsert: true });
    if (error) {
      console.error(`Upload failed for ${storagePath}: ${error.message}`);
      process.exit(1);
    }

    revisionRows.push({
      id: `60000000-0000-4000-8000-${String(revisionCounter).padStart(12, "0")}`,
      document_id: documentId,
      sequence: index + 1,
      label,
      file_name: fileName,
      content_type: "application/pdf",
      size_bytes: bytes.length,
      storage_path: storagePath,
      note: note ?? null,
      uploaded_at: uploadedAt,
    });
  }
}

// ignoreDuplicates: rows that already exist are skipped, never overwritten.
const docResult = await supabase.from("documents").upsert(documentRows, { onConflict: "id", ignoreDuplicates: true });
if (docResult.error) { console.error("documents:", docResult.error.message); process.exit(1); }
const revResult = await supabase.from("document_revisions").upsert(revisionRows, { onConflict: "id", ignoreDuplicates: true });
if (revResult.error) { console.error("document_revisions:", revResult.error.message); process.exit(1); }
// Which package each document belongs to (none = the whole tender).
const packageRows = documents
  .filter((doc) => doc.pkg)
  .map((doc) => ({
    tender_id: doc.tender,
    document_id: `50000000-0000-4000-8000-${String(doc.n).padStart(12, "0")}`,
    trade_package_id: doc.pkg,
  }));
const linkResult = await supabase.from("document_packages").upsert(packageRows, { onConflict: "document_id,trade_package_id", ignoreDuplicates: true });
if (linkResult.error) { console.error("document_packages:", linkResult.error.message); process.exit(1); }

console.log(`Dev seed: ${documentRows.length} documents, ${revisionRows.length} revisions, ${revisionRows.length} files in '${BUCKET}'.`);
