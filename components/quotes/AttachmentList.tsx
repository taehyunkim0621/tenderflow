import { ActionForm } from "@/components/ActionForm";
import { formatFileSize } from "@/lib/format";
import { removeAttachment } from "@/lib/quotes/attachment-actions";
import type { QuoteAttachment } from "@/types/quote";

// A quote's files. "removable" only on a draft.
export function AttachmentList({ attachments, removable = false }: {
  attachments: QuoteAttachment[];
  removable?: boolean;
}) {
  if (attachments.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1 text-sm">
      {attachments.map((file) => (
        <li key={file.id} className="flex flex-wrap items-center gap-3">
          {/* A plain <a>, not <Link>: this is a file download, not a page. */}
          <a href={`/quote-files/${file.id}`} className="text-primary underline">{file.fileName}</a>
          <span className="text-muted">{formatFileSize(file.sizeBytes)}</span>
          {removable && (
            <ActionForm action={removeAttachment}>
              <input type="hidden" name="attachmentId" value={file.id} />
              <button type="submit" className="text-xs text-muted hover:text-foreground">Remove</button>
            </ActionForm>
          )}
        </li>
      ))}
    </ul>
  );
}
