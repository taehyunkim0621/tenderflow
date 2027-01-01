import { ActionForm } from "@/components/ActionForm";
import { primaryClass, fieldClass } from "@/components/builder/fields";
import { QuestionThread } from "@/components/questions/QuestionThread";
import { askQuestion } from "@/lib/questions/actions";
import type { Question } from "@/lib/questions/queries";

export function SubcontractorQuestions({ tenderId, packages, questions, canAsk, builder }: {
  tenderId: string;
  packages: { id: string; name: string }[];
  questions: Question[];
  canAsk: boolean; // is the tender open?
  builder: string;
}) {
  if (questions.length === 0 && !canAsk) return null;
  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold">Questions and answers ({questions.length})</h2>
      {questions.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3">
          {questions.map((item) => (
            <li key={item.id} className="rounded-card border border-border bg-surface p-5">
              <QuestionThread item={item} />
            </li>
          ))}
        </ul>
      )}
      {canAsk && (
        <div className="mt-3 rounded-card border border-border bg-surface p-5">
          {/* resetKey: the box empties once the new question appears in the list. */}
          <ActionForm action={askQuestion} resetKey={questions.length} success="Question sent." className="flex flex-col gap-3 text-sm">
            <input type="hidden" name="tenderId" value={tenderId} />
            <label className="block">
              <span className="mb-1 block text-muted">About</span>
              <select name="packageId" className={fieldClass}>
                <option value="">The whole tender</option>
                {packages.map((pkg) => <option key={pkg.id} value={pkg.id}>{pkg.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-muted">Ask a question</span>
              <textarea name="question" rows={3} required maxLength={2000} className={fieldClass} />
            </label>
            <p className="text-muted">
              {builder} sees your company&apos;s name. Other companies never do, but they may see
              your question if the answer is for everyone, so leave out your name and prices.
            </p>
            <div><button type="submit" className={primaryClass}>Send question</button></div>
          </ActionForm>
        </div>
      )}
    </section>
  );
}
