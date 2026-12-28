import type { QuoteStatus } from "@/types/quote";

// The one rule both sides use: a company's CURRENT quote for a package is the latest one it
// submitted and has not withdrawn. Other submitted ones have been replaced.
//
// "<T extends ...>" means: works with any object that has these two fields, and hands back
// that same kind of object.
export function currentQuote<T extends { status: QuoteStatus; submittedAt?: string }>(
  quotes: T[],
): T | undefined {
  return quotes
    .filter((quote) => quote.status === "SUBMITTED")
    .sort((a, b) => Date.parse(b.submittedAt!) - Date.parse(a.submittedAt!))[0];
}
