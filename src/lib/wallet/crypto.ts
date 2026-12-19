/**
 * Vault encryption for locally persisted secrets (Web Crypto API).
 *
 *  KDF:    PBKDF2-HMAC-SHA256, 600,000 iterations (OWASP 2023+ guidance), 16-byte random salt
 *  Cipher: AES-256-GCM, 12-byte random IV, authenticated (tampering is detected)
 *
 * The derived key is non-extractable. Encrypted browser storage protects data at
 * rest, but it is NOT equivalent to a hardware wallet: malware or a malicious
 * browser extension on an unlocked device can still read decrypted keys.
 */
import { base64ToBytes, bytesToBase64 } from "@/lib/util/encoding";

export const KDF_ITERATIONS = 600_000;

export interface EncryptedBlob {
  version: 1;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string };
  ciphertext: string;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptJson(value: unknown, password: string, iterations = KDF_ITERATIONS): Promise<EncryptedBlob> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, iterations);
  const plaintext = enc.encode(JSON.stringify(value));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext));
  plaintext.fill(0);
  return {
    version: 1,
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt: bytesToBase64(salt) },
    cipher: { name: "AES-GCM", iv: bytesToBase64(iv) },
    ciphertext: bytesToBase64(ciphertext),
  };
}

export class WrongPasswordError extends Error {
  constructor() {
    super("Incorrect password");
    this.name = "WrongPasswordError";
  }
}

export async function decryptJson<T>(blob: EncryptedBlob, password: string): Promise<T> {
  if (blob.version !== 1 || blob.kdf.name !== "PBKDF2" || blob.cipher.name !== "AES-GCM") {
    throw new Error("Unsupported vault format");
  }
  const key = await deriveKey(password, base64ToBytes(blob.kdf.salt), blob.kdf.iterations);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(blob.cipher.iv) as BufferSource },
      key,
      base64ToBytes(blob.ciphertext) as BufferSource,
    );
  } catch {
    throw new WrongPasswordError();
  }
  return JSON.parse(dec.decode(plaintext)) as T;
}

export interface PasswordCheck {
  ok: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  issues: string[];
}

/** Minimum: 10 characters. Score rewards length and character variety. */
export function checkPassword(password: string): PasswordCheck {
  const issues: string[] = [];
  if (password.length < 10) issues.push("Use at least 10 characters.");
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (/^(.)\1+$/.test(password)) issues.push("Avoid repeating a single character.");
  const common = ["password", "123456", "qwerty", "letmein", "wallet", "bitcoin", "ethereum"];
  if (common.some((c) => password.toLowerCase().includes(c))) issues.push("Avoid common words like “password” or “wallet”.");
  let score = 0;
  if (password.length >= 10) score++;
  if (password.length >= 14) score++;
  if (classes >= 3) score++;
  if (password.length >= 18 || (classes === 4 && password.length >= 12)) score++;
  if (issues.length) score = Math.min(score, 1);
  return { ok: issues.length === 0, score: score as PasswordCheck["score"], issues };
}

/**
 * A session key lets the unlocked vault be re-encrypted after edits (new account,
 * rename) without keeping the plaintext password in memory. The CryptoKey is
 * non-extractable.
 */
export interface SessionKey {
  key: CryptoKey;
  salt: Uint8Array;
  iterations: number;
}

export async function sessionKeyFor(blob: EncryptedBlob, password: string): Promise<SessionKey> {
  const salt = base64ToBytes(blob.kdf.salt);
  return { key: await deriveKey(password, salt, blob.kdf.iterations), salt, iterations: blob.kdf.iterations };
}

export async function newSessionKey(password: string, iterations = KDF_ITERATIONS): Promise<SessionKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await deriveKey(password, salt, iterations), salt, iterations };
}

export async function encryptWithSessionKey(value: unknown, sk: SessionKey): Promise<EncryptedBlob> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = enc.encode(JSON.stringify(value));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, sk.key, plaintext));
  plaintext.fill(0);
  return {
    version: 1,
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations: sk.iterations, salt: bytesToBase64(sk.salt) },
    cipher: { name: "AES-GCM", iv: bytesToBase64(iv) },
    ciphertext: bytesToBase64(ciphertext),
  };
}
