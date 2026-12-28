import { createHash } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import bcrypt from "bcrypt";

import { authPolicy } from "./server-policy";
export const { minPassword, maxPassword } = authPolicy;

export function passwordFits(password: string) {
  return password.length <= 2 * maxPassword && Array.from(password).length <= maxPassword;
}

export async function hashPassword(password: string) {
  if (!passwordFits(password)) throw new RangeError("Password too long");
  return hash(password, {
    algorithm: 2, // Argon2id
    memoryCost: 19456, timeCost: 2, parallelism: 1,
  });
}

export async function verifyPassword({ password, hash }: { password: string; hash: string }) {
  if (!passwordFits(password)) return false;
  if (hash.startsWith("$argon2id$")) return verify(hash, password);
  // Existing bcrypt accounts retain the original byte limit until password change.
  return hash.startsWith("$2") && Buffer.byteLength(password) <= 72 && bcrypt.compare(password, hash);
}

export function newPasswordError(password: string) {
  if (!password.trim()) return "Enter a password.";
  if (!passwordFits(password)) return `Use at most ${maxPassword} characters.`;
  if (Array.from(password).length < minPassword) return `Use at least ${minPassword} characters.`;
  const compact = password.toLowerCase().replace(/[\s._!@#$%-]/g, "");
  if (/^(?:password|passw0rd|qwerty|letmein|welcome|thecharacterbinder)+\d*$/.test(compact)
    || /^(?:1234567890)+\d{0,9}$/.test(compact) || /^(.{1,6})\1+$/u.test(compact)) {
    return "That password is too common. Choose a different passphrase.";
  }
}

export async function breachError(password: string) {
  // SHA-1 is only the HIBP range lookup format. Never send the full digest.
  const digest = createHash("sha1").update(password).digest("hex").toUpperCase();
  const unavailable = "Password screening is unavailable. Please try again shortly.";
  try {
    const response = await fetch("https://api.pwnedpasswords.com/range/" + digest.slice(0, 5), {
      headers: { "Add-Padding": "true" },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(authPolicy.breachTimeout),
    });
    if (!response.ok) return unavailable;
    const rows = (await response.text()).trim().split(/\r?\n/);
    for (const row of rows) {
      if (!/^[A-F0-9]{35}:\d+$/i.test(row)) return unavailable;
      if (row.slice(0, 35).toUpperCase() === digest.slice(5) && Number(row.slice(36)) > 0)
        return "This password appeared in a known data breach. Choose a different password.";
    }
  } catch {
    return unavailable;
  }
}
