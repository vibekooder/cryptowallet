import { getAddress, isAddress } from "viem";

export type AddressCheck =
  | { ok: true; address: `0x${string}`; warning?: string }
  | { ok: false; error: string };

const BTC_RE = /^(bc1|tb1|bcrt1)[02-9ac-hj-np-z]{8,87}$|^[13mn2][a-km-zA-HJ-NP-Z1-9]{25,34}$/;
const SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Validates an EVM recipient and explains cross-network mistakes. */
export function checkEvmAddress(input: string, opts: { self?: string } = {}): AddressCheck {
  const v = input.trim();
  if (!v) return { ok: false, error: "Enter a recipient address." };
  if (BTC_RE.test(v)) return { ok: false, error: "This looks like a Bitcoin address. Bitcoin cannot be sent to or from an EVM network. Switch to the Bitcoin network." };
  if (v.endsWith(".eth")) return { ok: false, error: "ENS names are not supported yet. Paste the 0x address instead." };
  if (!v.startsWith("0x")) {
    if (SOL_RE.test(v)) return { ok: false, error: "This does not look like an EVM address (it may belong to another blockchain such as Solana)." };
    return { ok: false, error: "EVM addresses start with 0x." };
  }
  if (v.length !== 42) return { ok: false, error: "EVM addresses are 42 characters long (0x + 40 hex characters)." };
  if (!isAddress(v, { strict: false })) return { ok: false, error: "This address contains invalid characters." };
  // Mixed-case input carries an EIP-55 checksum; reject it if it does not match.
  const hasMixedCase = v.slice(2) !== v.slice(2).toLowerCase() && v.slice(2) !== v.slice(2).toUpperCase();
  if (hasMixedCase && !isAddress(v, { strict: true })) return { ok: false, error: "Checksum mismatch: one or more characters are wrong. Copy the address again." };
  const address = getAddress(v);
  if (address === "0x0000000000000000000000000000000000000000") return { ok: false, error: "Sending to the zero address burns funds permanently." };
  if (opts.self && address.toLowerCase() === opts.self.toLowerCase()) return { ok: true, address, warning: "This is your own address." };
  return { ok: true, address };
}
