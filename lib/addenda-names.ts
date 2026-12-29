import type { Addendum } from "@/types/addendum";

// "Addendum 2", or "Addenda 1 and 2", or "Addenda 1, 2 and 3".
export function addendaNames(addenda: Addendum[]) {
  const numbers = addenda.map((a) => a.number!).sort((a, b) => a - b);
  if (numbers.length === 1) return `Addendum ${numbers[0]}`;
  return `Addenda ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
}
