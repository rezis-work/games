import { bytesToHex, sha256Hex } from "./hmac.js";

/**
 * Generate a cryptographically random hex seed (default 32 bytes = 64 hex chars).
 */
export function generateSeed(byteLength = 32): string {
  if (!Number.isInteger(byteLength) || byteLength < 8 || byteLength > 128) {
    throw new Error("byteLength must be an integer between 8 and 128");
  }
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Commit to a server seed by publishing its SHA-256 hex digest before gameplay.
 */
export function hashServerSeed(serverSeed: string): string {
  return sha256Hex(serverSeed);
}

/**
 * Constant-time verification that a revealed server seed matches its previously published hash.
 */
export function verifyServerSeed(serverSeed: string, expectedHash: string): boolean {
  const actualHash = hashServerSeed(serverSeed);
  const normalizedExpected = expectedHash.toLowerCase();
  if (actualHash.length !== normalizedExpected.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < actualHash.length; i++) {
    diff |= actualHash.charCodeAt(i) ^ normalizedExpected.charCodeAt(i);
  }
  return diff === 0;
}
