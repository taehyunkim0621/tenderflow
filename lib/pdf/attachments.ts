import {
  clip, degrees, endPath, PDFDocument, popGraphicsState, pushGraphicsState, rectangle, rgb,
  scale as pdfScale, StandardFonts, type PDFPage,
} from "pdf-lib";

// Runs in the browser. Adds the certificates and files to the end of the proposal.
// @react-pdf/renderer draws new pages; pdf-lib is the one that can copy pages from other PDFs.

export type Attachment = { title: string; url: string };
export type LoadedAttachment = { title: string; source: PDFDocument };
export type Skipped = { title: string; reason: string };

const A4: [number, number] = [595.28, 841.89];

// A picture becomes one A4 page. Drawing it on a canvas first turns phone photos the right
// way up, which pdf-lib would not do by itself.
async function pictureAsPdf(file: Blob): Promise<PDFDocument> {
  const picture = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const shrink = Math.min(1, 2480 / Math.max(picture.width, picture.height));
  canvas.width = Math.round(picture.width * shrink);
  canvas.height = Math.round(picture.height * shrink);
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff"; // a transparent PNG would otherwise turn black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  const jpeg = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Could not read a picture."))), "image/jpeg", 0.9),
  );

  // The page is just the picture; it is fitted onto A4 with every other attached page.
  const pdf = await PDFDocument.create();
  const image = await pdf.embedJpg(await jpeg.arrayBuffer());
  pdf.addPage([image.width, image.height]).drawImage(image, { x: 0, y: 0 });
  return pdf;
}

// Downloads each attachment and checks it can be joined, before the proposal is drawn, so
// the list of attachments in it is true.
export async function loadAttachments(attachments: Attachment[]) {
  const loaded: LoadedAttachment[] = [];
  const skipped: Skipped[] = [];
  for (const { title, url } of attachments) {
    // A failed download stops everything: better no PDF than one with a page missing.
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not download ${title} (${response.status}).`);
    const file = await response.blob();

    if (file.type === "image/png" || file.type === "image/jpeg") {
      loaded.push({ title, source: await pictureAsPdf(file) });
    } else if (file.type === "application/pdf") {
      try {
        // A protected PDF throws here. Forcing it open can give blank pages, so we don't.
        const source = await PDFDocument.load(await file.arrayBuffer());
        // Filled-in form boxes become ordinary text, or they would be lost in the copy.
        if (source.getForm().getFields().length > 0) source.getForm().flatten();
        loaded.push({ title, source });
      } catch (failure) {
        console.warn(title, failure);
        skipped.push({ title, reason: "it is protected or damaged" });
      }
    } else {
      skipped.push({ title, reason: "Word and Excel files cannot be joined to a PDF" });
    }
  }
  return { loaded, skipped };
}

// PDF pages can be stored sideways with a "turn me" note. Everything below is worked out as
// the reader sees the page, then converted to the page's own coordinates.
const turnOf = (page: PDFPage) => ((page.getRotation().angle % 360) + 360) % 360;

// The point that the reader sees "across" from the left and "up" from the bottom.
function seen(page: PDFPage, across: number, up: number) {
  const { x, y, width, height } = page.getMediaBox();
  const points: Record<number, [number, number]> = {
    0: [x + across, y + up],
    90: [x + width - up, y + across],
    180: [x + width - across, y + height - up],
    270: [x + up, y + height - across],
  };
  const [px, py] = points[turnOf(page)] ?? points[0];
  return { x: px, y: py };
}

// Room left around an attached page. The bottom is larger, for the footer.
const EDGE = 14;
const FOOT = 48;
const HEAD = 68; // the top of an attachment's first page, which carries its heading

// Shrinks or grows a page from someone else's PDF to sit on A4 paper, above our footer.
function fitToA4(page: PDFPage, head: number) {
  const turn = turnOf(page);
  const sideways = turn % 180 !== 0;
  const box = page.getCropBox();
  const [w, h] = sideways ? [box.height, box.width] : [box.width, box.height];
  // A wide page goes on wide paper.
  const [paperW, paperH] = w > h ? [A4[1], A4[0]] : A4;
  const scale = Math.min((paperW - 2 * EDGE) / w, (paperH - head - FOOT) / h);

  // Wrap the old content in "shrink by this much, and keep hidden whatever was outside the
  // page before". pdf-lib's own page.scale() would also shrink what we draw afterwards.
  page.node.normalize();
  const context = page.doc.context;
  page.node.wrapContentStreams(
    context.register(context.contentStream([
      pushGraphicsState(), pdfScale(scale, scale),
      rectangle(box.x, box.y, box.width, box.height), clip(), endPath(),
    ])),
    context.register(context.contentStream([popGraphicsState()])),
  );
  page.scaleAnnotations(scale, scale); // stamps and notes sit outside the content

  // Then put an A4 sheet around it. The gaps are as the reader sees them.
  const side = (paperW - w * scale) / 2;
  const bottom = FOOT + (paperH - head - FOOT - h * scale) / 2;
  const top = paperH - h * scale - bottom;
  const gaps: Record<number, [number, number]> = {
    0: [side, bottom], 90: [top, side], 180: [side, top], 270: [bottom, side],
  };
  const [left, under] = gaps[turn] ?? gaps[0];
  const [sheetW, sheetH] = sideways ? [paperH, paperW] : [paperW, paperH];
  const sheet = [box.x * scale - left, box.y * scale - under, sheetW, sheetH] as const;
  page.setMediaBox(...sheet);
  page.setCropBox(...sheet);
  page.setBleedBox(...sheet);
  page.setTrimBox(...sheet);
  page.setArtBox(...sheet);
}

// "overlays" is a PDF of otherwise empty pages, laid over the attached ones. Pages come in
// pairs, tall then wide: the footer alone, then a heading with footer for each attachment.
export async function addAttachments(
  proposal: Blob,
  attachments: LoadedAttachment[],
  overlays: Blob,
): Promise<Blob> {
  const pdf = await PDFDocument.load(await proposal.arrayBuffer());
  const bytes = attachments.length > 0 ? await overlays.arrayBuffer() : undefined;
  const all = bytes
    ? await pdf.embedPdf(bytes, Array.from({ length: 2 + 2 * attachments.length }, (_, i) => i))
    : [];
  for (const [n, { source }] of attachments.entries()) {
    const copied = await pdf.copyPages(source, source.getPageIndices());
    for (const [i, page] of copied.entries()) {
      pdf.addPage(page);
      const first = i === 0;
      fitToA4(page, first ? HEAD : EDGE);
      const { width, height } = page.getMediaBox();
      const isWide = turnOf(page) % 180 === 0 ? width > height : height > width;
      const overlay = all[(first ? 2 + 2 * n : 0) + (isWide ? 1 : 0)];
      page.drawPage(overlay, { ...seen(page, 0, 0), rotate: degrees(turnOf(page)) });
    }
  }

  // Numbered here, after joining, so the total counts every page. The cover has no number.
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pages = pdf.getPages();
  pages.forEach((page, i) => {
    if (i === 0) return;
    const label = `${i + 1} of ${pages.length}`;
    const { width, height } = page.getMediaBox();
    const paperW = turnOf(page) % 180 === 0 ? width : height;
    // Level with the footer text, 18mm from the right.
    page.drawText(label, {
      ...seen(page, paperW - 51 - font.widthOfTextAtSize(label, 8), 30),
      rotate: degrees(turnOf(page)),
      font,
      size: 8,
      color: rgb(0.45, 0.45, 0.45),
    });
  });
  return new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" });
}
