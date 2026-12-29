import { Document, Font, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { textOn } from "@/lib/brand";

// Runs in the browser. Only load this file when a PDF is wanted: the library is large.

// A font file of our own. The PDF's built-in fonts garble names such as "Nguyễn".
Font.register({
  family: "Liberation",
  fonts: [
    { src: "/fonts/LiberationSans-Regular.ttf" },
    { src: "/fonts/LiberationSans-Bold.ttf", fontWeight: "bold" },
  ],
});

export type CoverDetails = {
  companyName: string;
  projectName: string;
  clientName: string;
  place: string;
  date: string;
  validityDays: number;
  colour: string;
};

const styles = StyleSheet.create({
  page: { fontFamily: "Liberation", padding: "28mm 22mm", justifyContent: "space-between" },
  company: { fontSize: 14, fontWeight: "bold" },
  title: { fontSize: 36, fontWeight: "bold", marginBottom: 14 },
  bar: { width: "30mm", height: 7, marginBottom: 18 },
  client: { fontSize: 13 },
  foot: { fontSize: 10 },
});

// <Page>, <View> and <Text> are the PDF versions of <div> and <p>.
function Cover(details: CoverDetails) {
  const text = textOn(details.colour);
  return (
    <Document title={`${details.projectName} proposal`} author={details.companyName}>
      <Page size="A4" style={[styles.page, { backgroundColor: details.colour, color: text }]}>
        <Text style={styles.company}>{details.companyName}</Text>
        <View>
          <Text style={styles.title}>{details.projectName}{"\n"}Tender Proposal</Text>
          <View style={[styles.bar, { backgroundColor: text }]} />
          <Text style={styles.client}>
            {details.clientName ? `Prepared for ${details.clientName}\n` : ""}
            {details.place}
          </Text>
        </View>
        <Text style={styles.foot}>
          {details.date} | Price valid for {details.validityDays} days
        </Text>
      </Page>
    </Document>
  );
}

export function createCoverPdf(details: CoverDetails): Promise<Blob> {
  return pdf(<Cover {...details} />).toBlob();
}
