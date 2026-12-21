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
