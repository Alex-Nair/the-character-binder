// Identity columns and their foreign keys are PostgreSQL int4. Keep
// revisions and sort orders separate, as those are safe-integer bigint fields.
export function validId(value: number) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647;
}
