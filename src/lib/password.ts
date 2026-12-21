import bcrypt from "bcrypt";

// bcrypt embeds a fresh random salt and the work factor in each stored hash.
export const BCRYPT_ROUNDS = 12;
export const BCRYPT_MAX_BYTES = 72;

export function passwordFits(password: string) {
  return Buffer.byteLength(password, "utf8") <= BCRYPT_MAX_BYTES;
}

export async function hashPassword(password: string) {
  if (!passwordFits(password)) throw new RangeError("Password exceeds bcrypt limit");
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword({ password, hash }: { password: string; hash: string }) {
  return passwordFits(password) && bcrypt.compare(password, hash);
}
export function newPasswordError(password: string) {
  if (!password.trim()) return "Enter a password.";
  if (!passwordFits(password)) return `Use at most ${BCRYPT_MAX_BYTES} bytes for your password.`;
  const missing = [];
  if (Array.from(password).length < 8) missing.push("at least 8 characters");
  if (!/\p{Ll}/u.test(password)) missing.push("a lowercase letter");
  if (!/\p{Lu}/u.test(password)) missing.push("an uppercase letter");
  if (!/\p{Nd}/u.test(password)) missing.push("a number");
  if (!/[\p{P}\p{S}]/u.test(password)) missing.push("a symbol");
  if (missing.length) return "Include " + new Intl.ListFormat("en").format(missing) + ".";
}
