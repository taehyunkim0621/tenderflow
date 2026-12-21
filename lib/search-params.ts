// Helpers for reading values out of a page's URL (?key=value) safely.
// URL values are plain text that anyone can type, so check them before use.

export type RawParams = Record<string, string | string[] | undefined>;

// If a param appears twice (?q=a&q=b) Next.js gives an array; take the first.
export function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

// Returns the matching item from `allowed`, or undefined for anything else.
// Because it returns the item from the list, TypeScript knows its exact type.
export function pickAllowed<T extends string>(
  allowed: readonly T[],
  value: string | undefined,
): T | undefined {
  return allowed.find((item) => item === value);
}
