import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Modern password hashing using Node's built-in scrypt with random salt.
 * Replaces the legacy repo's unsalted SHA-1 over plain HTTP.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derivedBuf = scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return timingSafeEqual(keyBuf, derivedBuf);
}

export function createSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export function createId(prefix: string): string {
  return `${prefix}-${randomBytes(8).toString("hex")}`;
}
