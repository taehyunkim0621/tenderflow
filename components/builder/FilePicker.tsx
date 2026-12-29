import { formatFileSize } from "@/lib/format";

// A file input that looks different once a file is chosen. The real <input> is visually
// hidden ("sr-only") but still there: clicking anywhere in the box opens it, and the
// keyboard can still reach it.
export function FilePicker({ label, accept, file, onChange, bare = false }: {
  label: string;
  accept: string;
  file: File | null; // what is chosen now
  onChange: (file: File | null) => void;
  // Set when the picker sits inside a form that must not send or require the file.
  bare?: boolean;
}) {
  return (
    <label className="block cursor-pointer">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      <span
        className={`flex items-center gap-3 rounded-md border bg-surface px-3 py-2 text-sm has-focus-visible:outline-2 has-focus-visible:outline-primary ${
          file ? "border-primary" : "border-dashed border-border"
        }`}
      >
        <input
          type="file"
          name={bare ? undefined : "file"}
          required={!bare}
          accept={accept}
          className="sr-only"
          onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        />
        <span className="min-w-0 grow truncate">
          {file ? (
            <>
              <span className="font-medium">{file.name}</span>
              <span className="text-muted"> · {formatFileSize(file.size)}</span>
            </>
          ) : (
            <span className="text-muted">No file chosen</span>
          )}
        </span>
        <span className="shrink-0 rounded-md bg-surface-muted px-3 py-1 font-medium">
          {file ? "Change file" : "Choose file"}
        </span>
      </span>
    </label>
  );
}
