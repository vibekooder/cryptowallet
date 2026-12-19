/**
 * BIP39 recovery phrase handling. Client-side only.
 * Uses @scure/bip39 (audited, zero-dependency) with the English wordlist.
 */
import { generateMnemonic as genMnemonic, mnemonicToSeed, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

export type MnemonicStrength = 128 | 256; // 12 or 24 words

export const WORDLIST: readonly string[] = wordlist;

/** Generates a new phrase from the platform CSPRNG (crypto.getRandomValues). */
export function generateMnemonic(strength: MnemonicStrength = 128): string {
  return genMnemonic(wordlist, strength);
}

/** Lower-cases and collapses whitespace so pasted phrases validate. */
export function normalizeMnemonic(input: string): string {
  return input.trim().toLowerCase().normalize("NFKD").split(/\s+/).join(" ");
}

export function isValidMnemonic(input: string): boolean {
  const phrase = normalizeMnemonic(input);
  const count = phrase.split(" ").length;
  if (![12, 15, 18, 21, 24].includes(count)) return false;
  return validateMnemonic(phrase, wordlist);
}

/** Explains why a phrase is invalid (word count, unknown words, checksum). */
export function describeMnemonicError(input: string): string | null {
  const phrase = normalizeMnemonic(input);
  if (!phrase) return "Enter your recovery phrase.";
  const words = phrase.split(" ");
  if (![12, 15, 18, 21, 24].includes(words.length)) {
    return `Recovery phrases have 12, 15, 18, 21 or 24 words. You entered ${words.length}.`;
  }
  const unknown = words.filter((w) => !wordlist.includes(w));
  if (unknown.length) {
    return `${unknown.length === 1 ? "This word is" : "These words are"} not in the BIP39 word list: ${unknown.slice(0, 3).join(", ")}${unknown.length > 3 ? "…" : ""}`;
  }
  if (!validateMnemonic(phrase, wordlist)) return "The checksum does not match. Check the order and spelling of each word.";
  return null;
}

export async function seedFromMnemonic(mnemonic: string, passphrase = ""): Promise<Uint8Array> {
  return mnemonicToSeed(normalizeMnemonic(mnemonic), passphrase);
}

/**
 * Picks `count` distinct random word positions (0-based) for the
 * "verify your recovery phrase" step.
 */
export function pickVerificationIndices(wordCount: number, count = 3): number[] {
  const picked = new Set<number>();
  const buf = new Uint32Array(1);
  while (picked.size < Math.min(count, wordCount)) {
    crypto.getRandomValues(buf);
    picked.add(buf[0] % wordCount);
  }
  return [...picked].sort((a, b) => a - b);
}
