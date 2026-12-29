import { Document, Font, Image, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { addAttachments, loadAttachments, type Skipped } from "@/lib/pdf/attachments";
import type { ProposalContent } from "@/lib/pdf/content";
import { proposalSectionLabels, type ProposalSection } from "@/lib/proposal-sections";

// Runs in the browser. Only load this file when a PDF is wanted: the library is large.

// A font file of our own. The PDF's built-in fonts garble names such as "Nguyễn".
Font.register({
  family: "Liberation",
  fonts: [
    { src: "/fonts/LiberationSans-Regular.ttf" },
    { src: "/fonts/LiberationSans-Bold.ttf", fontWeight: "bold" },
  ],
});
// Never split a word over two lines with a hyphen: it mangles names.
Font.registerHyphenationCallback((word) => [word]);

const INK = "#17202b";
const MUTED = "#5b6777";
const LINE = "#dde2e9";

// Line spacing goes on text, not on the page: on the page it makes the footer disappear.
const styles = StyleSheet.create({
  cover: { fontFamily: "Liberation", padding: "28mm 22mm", justifyContent: "space-between" },
  logoBox: { alignSelf: "flex-start", backgroundColor: "#ffffff", padding: 10, borderRadius: 4, marginBottom: 12 },
  logo: { maxWidth: 160, maxHeight: 70, objectFit: "contain" },
  title: { fontSize: 36, fontWeight: "bold", marginBottom: 14 },
  bar: { width: "30mm", height: 7, marginBottom: 18 },
  page: { fontFamily: "Liberation", padding: "20mm 18mm 24mm", fontSize: 10.5, color: INK },
  h2: { fontSize: 19, fontWeight: "bold" },
  h2bar: { width: "30mm", height: 6, marginTop: 5, marginBottom: 18 },
  attachmentHead: { position: "absolute", top: "8mm", left: "18mm", right: "18mm" },
  attachmentTitle: { fontSize: 14, fontWeight: "bold", maxLines: 1, textOverflow: "ellipsis" },
  attachmentBar: { width: "30mm", height: 5, marginTop: 5 },
  h3: { fontSize: 11.5, fontWeight: "bold", marginTop: 14, marginBottom: 6 },
  text: { fontSize: 10.5, lineHeight: 1.5 },
  paragraph: { fontSize: 10.5, lineHeight: 1.5, marginBottom: 9 },
  muted: { fontSize: 10, lineHeight: 1.5, color: MUTED },
  th: { flexDirection: "row", padding: "6 8", fontSize: 9, fontWeight: "bold" },
  row: { flexDirection: "row", padding: "7 8", borderBottom: `1 solid ${LINE}` },
  total: { flexDirection: "row", justifyContent: "space-between", padding: "9 8", fontSize: 12.5, fontWeight: "bold" },
  card: { border: `1 solid ${LINE}`, padding: 11, marginBottom: 10 },
  foot: { position: "absolute", bottom: "10mm", left: "18mm", right: "18mm", fontSize: 8, color: "#777777" },
});

// The user's typing, with its blank lines kept as paragraphs.
function Paragraphs({ text }: { text: string }) {
  return (
    <View>
      {text.split(/\n\s*\n/).map((paragraph, i) => (
        <Text key={i} style={styles.paragraph}>{paragraph.trim()}</Text>
      ))}
    </View>
  );
}

// Text on white takes the brand colour, unless it is too pale to read.
const onWhite = (c: ProposalContent) => (c.textOnColour === "#ffffff" ? c.colour : INK);

function Table({ content, head, widths, rows }: {
  content: ProposalContent;
  head: string[];
  widths: number[];
  rows: string[][];
}) {
  const cell = (text: string, i: number) => (
    <Text key={i} style={{ flex: widths[i], paddingRight: 6, textAlign: i > 0 && i === head.length - 1 ? "right" : "left" }}>
      {text}
    </Text>
  );
  return (
    <View>
      <View style={[styles.th, { backgroundColor: content.colour, color: content.textOnColour }]}>{head.map(cell)}</View>
      {rows.map((row, n) => <View key={n} style={styles.row} wrap={false}>{row.map(cell)}</View>)}
    </View>
  );
}

// What goes under each heading. null = nothing to show, so the section gets no page.
function body(section: ProposalSection, c: ProposalContent): ReactNode {
  switch (section) {
    case "COVER_LETTER":
      return c.coverLetter ? (
        <View>
          <Text style={styles.paragraph}>{c.date}</Text>
          <Text style={styles.paragraph}>
            {[c.client.contact, c.client.name, c.client.address].filter(Boolean).join("\n")}
          </Text>
          <Text style={[styles.paragraph, { fontWeight: "bold" }]}>Tender for {c.projectName}</Text>
          <Paragraphs text={c.coverLetter} />
          <View wrap={false}>
            <Text style={[styles.text, { marginTop: 36 }]}>_______________________</Text>
            <Text style={styles.text}>{[c.signatory, c.companyName].filter(Boolean).join(", ")}</Text>
          </View>
        </View>
      ) : null;
    case "PRICE":
      return c.price ? (
        <View>
          <Table content={c} head={["Item", "Amount"]} widths={[3, 1]}
            rows={[["Lump sum, excluding GST", c.price.excludingGst], ["GST (10%)", c.price.gst]]} />
          <View style={styles.total}><Text>Total including GST</Text><Text>{c.price.includingGst}</Text></View>
          <Text style={styles.muted}>This price stays valid for {c.validityDays} days from {c.date}.</Text>
          {c.price.inclusions ? <View><Text style={styles.h3}>Included</Text><Text style={styles.text}>{c.price.inclusions}</Text></View> : null}
          {c.price.exclusions ? <View><Text style={styles.h3}>Excluded</Text><Text style={styles.text}>{c.price.exclusions}</Text></View> : null}
        </View>
      ) : null;
    case "TEAM":
      return c.team.length ? (
        <View>
          {c.team.map((person, i) => (
            <View key={i} style={[styles.card, { borderTop: `4 solid ${c.colour}` }]} wrap={false}>
              <Text style={{ fontWeight: "bold" }}>{person.name}</Text>
              <Text style={styles.muted}>{person.position}</Text>
              {person.qualifications ? <Text style={[styles.text, { marginTop: 5 }]}>{person.qualifications}</Text> : null}
              {person.experience ? <Text style={[styles.text, { marginTop: 5 }]}>{person.experience}</Text> : null}
            </View>
          ))}
        </View>
      ) : null;
    case "PAST_PROJECTS":
      return c.projects.length ? (
        <View>
          {c.projects.map((past, i) => (
            <View key={i} style={[styles.card, { borderTop: `4 solid ${c.colour}` }]} wrap={false}>
              <Text style={{ fontWeight: "bold" }}>{past.name}</Text>
              {past.details ? <Text style={styles.muted}>{past.details}</Text> : null}
              {past.description ? <Text style={[styles.text, { marginTop: 5 }]}>{past.description}</Text> : null}
            </View>
          ))}
        </View>
      ) : null;
    case "APPROACH":
      return c.approach ? <Paragraphs text={c.approach} /> : null;
    case "SUBCONTRACTORS": {
      if (!c.subcontractors.length) return null;
      const values = c.subcontractors.some((s) => s.value);
      return (
        <Table content={c} widths={values ? [2, 3, 1.5] : [2, 3]}
          head={values ? ["Trade", "Company", "Value, excl. GST"] : ["Trade", "Company"]}
          rows={c.subcontractors.map((s) => (values ? [s.trade, s.company, s.value ?? ""] : [s.trade, s.company]))} />
      );
    }
    case "INSURANCES":
      return c.insurances.length ? (
        <Table content={c} widths={[3, 2, 2, 1.5]} head={["Document", "Number", "Sum insured", "Expires"]}
          rows={c.insurances.map((d) => [d.name, d.number, d.cover, d.expires])} />
      ) : null;
  }
}

// The same footer on our pages and on attached ones. "fixed" repeats it on every page a long
// section runs onto. Page numbers are added later, once the attached pages can be counted.
function Footer({ content: c }: { content: ProposalContent }) {
  return (
    <View style={styles.foot} fixed>
      <Text>{c.companyName} | {c.projectName}</Text>
    </View>
  );
}

// Empty pages carrying only a footer, or a heading and footer, laid over the attached pages.
function Overlays({ content: c, titles }: { content: ProposalContent; titles: string[] }) {
  const headings = [null, ...titles.map((title, i) => `Attachment ${i + 1}: ${title}`)];
  return (
    <Document>
      {headings.flatMap((heading, i) =>
        (["portrait", "landscape"] as const).map((orientation) => (
          <Page key={`${i}-${orientation}`} size="A4" orientation={orientation} style={styles.page}>
            {heading ? (
              <View style={styles.attachmentHead}>
                <Text style={[styles.attachmentTitle, { color: onWhite(c) }]}>{heading}</Text>
                <View style={[styles.attachmentBar, { backgroundColor: c.colour }]} />
              </View>
            ) : null}
            <Footer content={c} />
          </Page>
        )),
      )}
    </Document>
  );
}

// <Page>, <View> and <Text> are the PDF versions of <div> and <p>.
function Proposal({ content: c, attached }: { content: ProposalContent; attached: string[] }) {
  const pages: { key: string; content: ReactNode }[] = c.sections.flatMap((section) => {
    const content = body(section, c);
    if (!content) return [];
    return [{
      key: section as string,
      content: (
        <View>
          <Text style={[styles.h2, { color: onWhite(c) }]}>{proposalSectionLabels[section]}</Text>
          <View style={[styles.h2bar, { backgroundColor: c.colour }]} />
          {content}
        </View>
      ),
    }];
  });
  // With no sections there is still somewhere to list the attachments.
  if (pages.length === 0 && attached.length > 0) pages.push({ key: "ATTACHMENTS", content: null });

  return (
    <Document title={`${c.projectName} proposal`} author={c.companyName}>
      <Page size="A4" style={[styles.cover, { backgroundColor: c.colour, color: c.textOnColour }]}>
        <View>
          {/* The white box keeps a dark logo readable on a dark colour. */}
          {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image has no alt */}
          {c.logoUrl ? <View style={styles.logoBox}><Image src={c.logoUrl} style={styles.logo} /></View> : null}
          <Text style={{ fontSize: 14, fontWeight: "bold" }}>{c.companyName}</Text>
        </View>
        <View>
          <Text style={styles.title}>{c.projectName}{"\n"}Tender Proposal</Text>
          <View style={[styles.bar, { backgroundColor: c.textOnColour }]} />
          <Text style={{ fontSize: 13 }}>
            {c.client.name ? `Prepared for ${c.client.name}\n` : ""}{c.place}
          </Text>
        </View>
        <Text style={{ fontSize: 10, lineHeight: 1.5 }}>
          {[`${c.date} | Price valid for ${c.validityDays} days`, c.companyLines.join(" | ")].filter(Boolean).join("\n")}
        </Text>
      </Page>

      {pages.map(({ key, content }, i) => (
        <Page key={key} size="A4" style={styles.page}>
          {content}
          {/* The list of what follows goes at the end of the last section. */}
          {i === pages.length - 1 && attached.length > 0 ? (
            <View wrap={false} style={{ marginTop: 24 }}>
              <Text style={[styles.h3, { color: onWhite(c) }]}>Attachments</Text>
              {attached.map((title, n) => <Text key={n} style={styles.text}>{n + 1}. {title}</Text>)}
            </View>
          ) : null}
          <Footer content={c} />
        </Page>
      ))}
    </Document>
  );
}

// Fetched here rather than left to the library, which would leave the logo out without a word.
async function asDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load the logo (${response.status}).`);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// "skipped" is what the user must send separately, so the page can tell them.
export async function createProposalPdf(content: ProposalContent): Promise<{ blob: Blob; skipped: Skipped[] }> {
  const logoUrl = content.logoUrl && (await asDataUrl(content.logoUrl));
  const { loaded, skipped } = await loadAttachments(content.attachments);
  const titles = loaded.map((a) => a.title);
  const styled = await pdf(<Proposal content={{ ...content, logoUrl }} attached={titles} />).toBlob();
  const overlays = await pdf(<Overlays content={content} titles={titles} />).toBlob();
  return { blob: await addAttachments(styled, loaded, overlays), skipped };
}
