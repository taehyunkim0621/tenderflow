import { ActionForm } from "@/components/ActionForm";
import { buttonClass, fieldClass, primaryClass } from "@/components/builder/fields";
import { QuestionThread } from "@/components/questions/QuestionThread";
import { addQuestionNote, answerQuestion } from "@/lib/questions/actions";
import type { Question } from "@/lib/questions/queries";

export function BuilderQuestions({ questions, canAnswer }: {
  questions: Question[]; // unanswered ones come first
  canAnswer: boolean; // is the tender open?
}) {
  const waiting = questions.filter((item) => !item.answer).length;
  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold">
        Questions ({questions.length}){waiting > 0 && ` · ${waiting} to answer`}
      </h2>
      {questions.length === 0 && <p className="mt-1 text-sm text-muted">No questions yet.</p>}
      <ul className="mt-3 flex flex-col gap-3">
        {questions.map((item) => (
          <li key={item.id} className="rounded-card border border-border bg-surface p-5">
            <QuestionThread item={item} />
            {canAnswer && !item.answer && <AnswerForm item={item} />}
            {canAnswer && item.answer && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-muted">Add a note</summary>
                <ActionForm action={addQuestionNote} resetKey={item.notes.length} success="Note added." className="mt-2 flex flex-col gap-2 text-sm">
                  <input type="hidden" name="questionId" value={item.id} />
                  <textarea name="note" rows={2} required maxLength={2000} aria-label="Note" className={fieldClass} />
                  <p className="text-muted">The same people see it. It cannot be edited or deleted.</p>
                  <div><button type="submit" className={buttonClass}>Send note</button></div>
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AnswerForm({ item }: { item: Question }) {
  return (
    <ActionForm action={answerQuestion} className="mt-4 flex flex-col gap-3 border-t border-border pt-4 text-sm">
      <input type="hidden" name="questionId" value={item.id} />
      <label className="block">
        <span className="mb-1 block text-muted">Your answer</span>
        <textarea name="answer" rows={3} required maxLength={2000} className={fieldClass} />
      </label>
      {/* No choice is pre-selected, so nothing becomes public by accident. */}
      <fieldset>
        <legend className="mb-1 text-muted">Who sees it?</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="visibility" value="ASKER" required /> Only {item.companyName}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="visibility" value="EVERYONE" /> Everyone pricing this
        </label>
      </fieldset>
      <label className="block">
        <span className="mb-1 block text-muted">
          Question as others will see it (if for everyone). Remove names and prices.
        </span>
        <textarea name="publishedQuestion" rows={2} maxLength={2000} defaultValue={item.question} className={fieldClass} />
      </label>
      <p className="text-muted">
        An answer does not change the scope: for that, issue an addendum. It cannot be edited or deleted.
      </p>
      <div><button type="submit" className={primaryClass}>Send answer</button></div>
    </ActionForm>
  );
}
