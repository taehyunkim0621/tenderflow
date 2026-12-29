export const DEFAULT_BRAND_COLOUR = "#1b3a5c"; // the navy a proposal uses until a company picks its own

const DARK = "#17202b";
const WHITE = "#ffffff";

// White text disappears on a pale colour, so use dark text there.
export function textOn(colour: string) {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(colour.slice(start, start + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? DARK : WHITE;
}
