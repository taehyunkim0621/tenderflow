// The check digits of Australian business numbers. The database has the same two rules
// (is_valid_abn, is_valid_acn); this copy lets the form say which box is wrong.
// Both expect digits only, already the right length.

const ABN_WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];

export function isValidAbn(abn: string) {
  if (!/^\d{11}$/.test(abn)) return false;
  // Take 1 from the first digit, weight every digit, and the total must divide by 89.
  const total = ABN_WEIGHTS.reduce(
    (sum, weight, i) => sum + (Number(abn[i]) - (i === 0 ? 1 : 0)) * weight,
    0,
  );
  return total % 89 === 0;
}

export function isValidAcn(acn: string) {
  if (!/^\d{9}$/.test(acn)) return false;
  // Weights 8 down to 1; the 9th digit brings the total up to the next ten.
  let total = 0;
  for (let i = 0; i < 8; i++) total += Number(acn[i]) * (8 - i);
  return (10 - (total % 10)) % 10 === Number(acn[8]);
}
