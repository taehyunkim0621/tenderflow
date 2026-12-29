import { ActionForm } from "@/components/ActionForm";
import { buttonClass, fieldClass } from "@/components/builder/fields";
import { addCompanyNote, deleteCompanyNote } from "@/lib/builder/actions";
import type { CompanyNote } from "@/lib/company-records";
import { formatDate } from "@/lib/format";

export function CompanyNotes({ organisationId, notes }: {
  organisationId: string;
  notes: CompanyNote[]; // newest first
}) {
  return (
    <section className="mt-6 rounded-card border border-border bg-surface p-6 text-sm">
      <h2 className="text-lg font-semibold">Private notes</h2>
      {/* resetKey: an empty box again after a note has been added. */}
      <ActionForm resetKey={notes.length} action={addCompanyNote} className="mt-3 flex flex-col items-start gap-2">
        <input type="hidden" name="organisationId" value={organisationId} />
        <textarea name="body" required maxLength={2000} rows={3} aria-label="New note" className={fieldClass} />
        <button type="submit" className={buttonClass}>Add note</button>
      </ActionForm>

      {notes.length > 0 && (
        <ul className="mt-3 divide-y divide-border">
          {notes.map((note) => (
            <li key={note.id} className="py-3">
              {/* whitespace-pre-line keeps the line breaks the author typed. */}
              <p className="whitespace-pre-line">{note.body}</p>
              <p className="mt-1 text-xs text-muted">
                {note.author ?? "Someone who has left"} · {formatDate(note.createdAt)}
              </p>
              {note.canDelete && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-muted hover:text-foreground">Delete</summary>
                  <ActionForm action={deleteCompanyNote} className="mt-2">
                    <input type="hidden" name="noteId" value={note.id} />
                    <button type="submit" className={buttonClass}>Confirm delete</button>
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
