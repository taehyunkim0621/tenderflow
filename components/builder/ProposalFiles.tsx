"use client";

import { useState, useTransition } from "react";
import { buttonClass, fieldClass } from "@/components/builder/fields";
import { ProposalUpload } from "@/components/builder/ProposalUpload";
import { addProposalFile, deleteProposalFile, moveProposalFile } from "@/lib/builder/proposal-file-actions";
import type { ProposalFile } from "@/lib/proposals";
import type { ActionState } from "@/types/action-state";

// What the client asks for that is not kept on the Company page. A line with no file is
// "missing". Each change saves at once.
//
// This sits INSIDE the proposal form, so it has no <form> of its own: its buttons are
// type="button" and call the Server Actions directly. Its inputs have no "name", so the
// proposal form does not send them.
export function ProposalFiles({ tenderId, files }: { tenderId: string; files: ProposalFile[] }) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(
    action: (previous: ActionState, formData: FormData) => Promise<ActionState>,
    fields: Record<string, string>,
    done?: () => void,
  ) {
    const formData = new FormData();
    for (const [name, value] of Object.entries(fields)) formData.set(name, value);
    startTransition(async () => {
      const result = await action({ error: null }, formData);
      setError(result.error);
      if (!result.error) done?.();
    });
  }

  function add() {
    if (!title.trim()) return setError("Type what the client asks for.");
    run(addProposalFile, { tenderId, title }, () => setTitle(""));
  }

  return (
    <>
      <ul className="mt-3 flex flex-col gap-2">
        {files.map((file, index) => (
          <li key={file.id} className="rounded-md border border-border p-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-40 grow">
                <span className="block font-medium">{file.title}</span>
                {file.fileName && (
                  <span className="block text-muted">
                    <a href={file.url} target="_blank" rel="noreferrer" className="underline">{file.fileName}</a>
                    {!/\.(pdf|png|jpe?g)$/i.test(file.fileName) && " · Word or Excel: a separate download"}
                  </span>
                )}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  file.fileName ? "bg-status-quoted-bg text-status-quoted-fg" : "bg-status-closing-bg text-status-closing-fg"
                }`}
              >
                {file.fileName ? "Attached" : "Missing"}
              </span>
              {files.length > 1 && (
                <span className="flex gap-1">
                  {(["up", "down"] as const).map((direction) => (
                    <button
                      key={direction}
                      type="button"
                      disabled={isPending || index === (direction === "up" ? 0 : files.length - 1)}
                      onClick={() => run(moveProposalFile, { fileId: file.id, direction })}
                      aria-label={`Move ${file.title} ${direction}`}
                      className="h-8 w-8 rounded-md border border-border hover:bg-surface-muted disabled:opacity-30"
                    >
                      {direction === "up" ? "↑" : "↓"}
                    </button>
                  ))}
                </span>
              )}
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-muted hover:text-foreground">
                {file.fileName ? "Replace or remove" : "Attach or remove"}
              </summary>
              <ProposalUpload fileId={file.id} replaces={Boolean(file.fileName)} />
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(deleteProposalFile, { fileId: file.id })}
                className="mt-2 text-xs underline"
              >
                Remove {file.title}
              </button>
            </details>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block min-w-48 grow">
          <span className="mb-1 block text-muted">What the client asks for, such as Construction program</span>
          <input
            value={title}
            maxLength={200}
            className={fieldClass}
            onChange={(event) => setTitle(event.target.value)}
            // Enter adds the line. Without this it would save the whole proposal.
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              add();
            }}
          />
        </label>
        <button type="button" disabled={isPending} onClick={add} className={buttonClass}>+ Add</button>
      </div>
      {error && <p role="alert" className="mt-1.5 text-xs text-status-closing-fg">{error}</p>}
    </>
  );
}
