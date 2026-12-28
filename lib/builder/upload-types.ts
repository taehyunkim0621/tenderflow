// The files a tender accepts. The storage bucket enforces the same list and size; this copy
// lets the browser refuse a wrong file before sending it.
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const ACCEPTED_FILES = Object.keys(TYPES).map((ending) => `.${ending}`).join(",");

// Decided from the file name, because some computers report no type for Office files.
export function contentTypeFor(fileName: string): string | undefined {
  return TYPES[fileName.split(".").pop()?.toLowerCase() ?? ""];
}
