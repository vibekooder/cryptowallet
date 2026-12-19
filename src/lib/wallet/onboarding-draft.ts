/**
 * In-memory draft for the create-wallet flow. Never persisted: a page reload
 * discards the unverified phrase, which is the safe default.
 */
let draft: { mnemonic: string; password: string } | null = null;

export function setDraft(d: { mnemonic: string; password: string }) {
  draft = d;
}
export function getDraft() {
  return draft;
}
export function clearDraft() {
  draft = null;
}
