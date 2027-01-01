import { formatDateTime } from "@/lib/format";
import type { Question } from "@/lib/questions/queries";

// One question with its answer and any later notes. Both kinds of company use it.
export function QuestionThread({ item }: { item: Question }) {
  return (
    <div className="text-sm">
      <p className="text-muted">
        {item.packageName ?? "Whole tender"} · {formatDateTime(item.askedAt)}
        {item.companyName && ` · ${item.companyName}`}
        {item.isMine && " · Your company asked"}
      </p>
      {/* whitespace-pre-line keeps the writer's line breaks. */}
      <p className="mt-1 whitespace-pre-line font-medium">{item.question}</p>
      {item.publishedQuestion && (
        <p className="mt-1 text-muted">Published to others as: {item.publishedQuestion}</p>
      )}
      {item.answer ? (
        <div className="mt-2 border-l-2 border-primary pl-3">
          <p className="whitespace-pre-line">{item.answer}</p>
          <p className="mt-1 text-xs text-muted">
            Answered {formatDateTime(item.answeredAt!)} ·{" "}
            {item.visibility === "EVERYONE"
              ? "Everyone can see this"
              : item.isMine ? "Only your company can see this" : "Only the company that asked can see this"}
          </p>
          {item.notes.map((note) => (
            <p key={note.createdAt} className="mt-2 whitespace-pre-line">
              <span className="font-medium">Added {formatDateTime(note.createdAt)}:</span> {note.body}
            </p>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-muted">Not answered</p>
      )}
    </div>
  );
}
