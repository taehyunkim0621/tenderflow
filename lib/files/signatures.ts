// Does a file really contain what its name says? No imports, so it can be tested on its own.
//
// This recognises the FORMAT of a file. It is not a virus scanner.

// Returns bytes from..to (both included). A negative "from" means "the last -from bytes".
export type ReadBytes = (from: number, to?: number) => Promise<Uint8Array>;

const STARTS: Record<string, number[]> = {
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d], // %PDF-
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  jpg: [0xff, 0xd8, 0xff],
  jpeg: [0xff, 0xd8, 0xff],
  docx: [0x50, 0x4b, 0x03, 0x04], // Word and Excel files are ZIP files inside
  xlsx: [0x50, 0x4b, 0x03, 0x04],
};

// The part that makes a ZIP a Word or Excel file.
const OFFICE_PARTS: Record<string, string> = { docx: "word/document.xml", xlsx: "xl/workbook.xml" };

export async function contentMatchesName(fileName: string, read: ReadBytes): Promise<boolean> {
  const ending = fileName.trim().split(".").pop()?.toLowerCase() ?? "";
  const start = STARTS[ending];
  if (!start) return false;

  const head = await read(0, start.length - 1);
  if (!start.every((byte, i) => head[i] === byte)) return false;

  const part = OFFICE_PARTS[ending];
  if (!part) return true;

  const names = await zipFileList(read);
  // vbaProject.bin holds macros (programs inside an Office file).
  return names !== null && names.includes(part) && !names.toLowerCase().includes("vbaproject.bin");
}

// A ZIP keeps a list of its file names near the END. Returns that list as text (names appear
// in it as plain characters), or null if this is not a readable ZIP.
async function zipFileList(read: ReadBytes): Promise<string | null> {
  const tail = await read(-65_557); // the largest the closing record can be
  const view = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  for (let at = tail.length - 22; at >= 0; at--) {
    if (view.getUint32(at, true) !== 0x06054b50) continue; // the closing record's marker
    const size = view.getUint32(at + 12, true);
    const offset = view.getUint32(at + 16, true);
    if (size === 0 || size > 5_000_000 || offset === 0xffffffff) return null;
    return new TextDecoder().decode(await read(offset, offset + size - 1));
  }
  return null;
}
