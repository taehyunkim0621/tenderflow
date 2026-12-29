import { ActionForm } from "@/components/ActionForm";
import { buttonClass, fieldClass, primaryClass } from "@/components/builder/fields";
import { setAwardReview } from "@/lib/builder/actions";
import type { HistoryEntry } from "@/lib/company-records";
import { formatDate } from "@/lib/format";

const STARS = [1, 2, 3, 4, 5];

// The rating and written review of one awarded package, under its history line.
export function AwardReview({ awardId, entry }: { awardId: string; entry: HistoryEntry }) {
  const { rating, review, reviewedAt, reviewedBy } = entry;
  return (
    <div className="w-full">
      {rating && (
        <>
          <p>
            <span role="img" aria-label={`${rating} out of 5`} className="text-lg">
              <span className="text-amber-500">{"★".repeat(rating)}</span>
              <span className="text-border">{"★".repeat(5 - rating)}</span>
            </span>
            <span className="ml-2 text-xs text-muted">
              {reviewedBy ?? "Someone who has left"}
              {reviewedAt && ` · ${formatDate(reviewedAt)}`}
            </span>
          </p>
          {/* whitespace-pre-line keeps the line breaks the author typed. */}
          {review && <p className="whitespace-pre-line">{review}</p>}
        </>
      )}

      <details className="mt-1">
        <summary className="cursor-pointer text-muted hover:text-foreground">
          {rating ? "✎ Edit review" : "★ Write a review"}
        </summary>
        {/* resetKey: fresh fields when the saved review changes. */}
        <ActionForm
          resetKey={reviewedAt ?? "none"}
          success={rating ? "Review saved." : undefined}
          action={setAwardReview}
          className="mt-2 flex flex-col items-start gap-2"
        >
          <input type="hidden" name="awardId" value={awardId} />
          {/* The review this page is showing, so a colleague's is not overwritten. */}
          <input type="hidden" name="seenAt" value={reviewedAt ?? ""} />

          {/* Radio buttons drawn as stars. A star is lit when it, or a later one, is picked.
              "has-[...]" does that in CSS, so React does not have to remember the choice. */}
          <span className="flex" role="radiogroup" aria-label="Rating">
            {STARS.map((value) => (
              <label
                key={value}
                title={`${value} out of 5`}
                className="cursor-pointer px-0.5 text-2xl leading-none text-border has-[:checked]:text-amber-500 has-[~label>:checked]:text-amber-500 has-[:focus-visible]:outline-2"
              >
                <input
                  type="radio"
                  name="rating"
                  value={value}
                  required
                  defaultChecked={rating === value}
                  aria-label={`${value} out of 5`}
                  className="sr-only"
                />
                ★
              </label>
            ))}
          </span>

          <textarea
            name="comment"
            maxLength={1000}
            rows={3}
            defaultValue={review}
            aria-label="Review"
            placeholder="How did the work go? (optional)"
            className={fieldClass}
          />
          <button type="submit" className={primaryClass}>Save review</button>
        </ActionForm>

        {rating && (
          <ActionForm action={setAwardReview} className="mt-2">
            <input type="hidden" name="awardId" value={awardId} />
            <input type="hidden" name="seenAt" value={reviewedAt ?? ""} />
            <input type="hidden" name="delete" value="yes" />
            <button type="submit" className={buttonClass}>Delete review</button>
          </ActionForm>
        )}
      </details>
    </div>
  );
}
