import type { HistoryItem } from "@/lib/history/types";

/**
 * Wallet monitoring heuristics over real transaction history and on-chain
 * approval state. Alerts are prompts to look closer, not verdicts.
 */
export type AlertLevel = "danger" | "warning" | "info";
export type AlertCategory = "approval" | "poisoning" | "unknown_token" | "unusual_transfer" | "failed" | "new_contract";

export interface WalletAlert {
  id: string;
  level: AlertLevel;
  category: AlertCategory;
  title: string;
  detail: string;
  networkId?: string;
  hash?: string;
  /** Requires the alerts.advanced entitlement. */
  advanced?: boolean;
}

export interface ApprovalState {
  networkId: string;
  kind: "erc20" | "all";
  token: string;
  tokenSymbol: string;
  /** ERC-20 decimals when known. */
  decimals?: number;
  spender: string;
  /** Current on-chain allowance (erc20) in base units. */
  allowance?: bigint;
  unlimited?: boolean;
  /** setApprovalForAll currently enabled. */
  approvedForAll?: boolean;
  spenderIsContract: boolean;
  /** Flags from the security-data provider, when available. */
  spenderFlags?: string[];
}

const lc = (s: string | undefined | null) => (s ?? "").toLowerCase();

/** True when two different addresses share the same visible prefix and suffix (address poisoning). */
export function looksLikePoisoning(candidate: string, known: string, chars = 4) {
  const a = lc(candidate);
  const b = lc(known);
  if (a === b || a.length < 12 || b.length < 12) return false;
  const pa = a.startsWith("0x") ? a.slice(2) : a;
  const pb = b.startsWith("0x") ? b.slice(2) : b;
  return pa.slice(0, chars) === pb.slice(0, chars) && pa.slice(-chars) === pb.slice(-chars);
}

function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function generateAlerts(input: {
  items: HistoryItem[];
  owners: string[];
  /** Lower-cased token contract addresses the wallet knows (registry + user-added). */
  knownTokens: Set<string>;
  approvals?: ApprovalState[];
  now?: number;
}): WalletAlert[] {
  const now = input.now ?? Date.now();
  const owners = new Set(input.owners.map(lc));
  const alerts: WalletAlert[] = [];
  const items = [...input.items].sort((a, b) => (a.timestamp || now) - (b.timestamp || now)); // oldest first

  // Approvals (on-chain state, not just history).
  for (const a of input.approvals ?? []) {
    const active = a.kind === "erc20" ? (a.allowance ?? 0n) > 0n : a.approvedForAll;
    if (!active) continue;
    const id = `approval:${a.networkId}:${lc(a.token)}:${lc(a.spender)}`;
    if (a.spenderFlags?.length) {
      alerts.push({ id: `${id}:flagged`, level: "danger", category: "approval", networkId: a.networkId, title: `Approval to a flagged address (${a.tokenSymbol})`, detail: `The spender is reported for: ${a.spenderFlags.join(", ")}. Revoke this approval now.` });
    }
    if (!a.spenderIsContract) {
      alerts.push({ id: `${id}:eoa`, level: "danger", category: "approval", networkId: a.networkId, title: `${a.tokenSymbol} approval to a personal address`, detail: "Approvals normally go to smart contracts. A personal (non-contract) spender is a common sign of a phishing approval." });
    } else if (a.kind === "all") {
      alerts.push({ id, level: "warning", category: "approval", networkId: a.networkId, title: `Operator can move all ${a.tokenSymbol} NFTs`, detail: "setApprovalForAll is active. Revoke it if you no longer use this marketplace or app." });
    } else if (a.unlimited) {
      alerts.push({ id, level: "warning", category: "approval", networkId: a.networkId, title: `Unlimited ${a.tokenSymbol} approval`, detail: "A contract can spend all of this token at any time. Revoke it if you no longer use the app." });
    }
  }

  const outgoingCounterparties = new Set<string>();
  const seenContracts = new Set<string>();
  const outByAsset = new Map<string, number[]>();

  for (const t of items) {
    const recent = !t.timestamp || now - t.timestamp < 90 * 86_400_000;
    if (t.status === "failed" && recent && owners.has(lc(t.from))) {
      alerts.push({ id: `failed:${t.id}`, level: "info", category: "failed", networkId: t.networkId, hash: t.hash, title: "Failed transaction", detail: "This transaction reverted. The network fee was still charged. Check the contract and amount before retrying." });
    }

    if (t.direction === "in" && !owners.has(lc(t.from))) {
      // Unknown token airdrops.
      if (t.tokenAddress && !input.knownTokens.has(lc(t.tokenAddress)) && recent) {
        // One alert per token contract (the latest transfer wins), not one per airdrop.
        alerts.push({ id: `unknown:${t.networkId}:${lc(t.tokenAddress)}`, level: "warning", category: "unknown_token", networkId: t.networkId, hash: t.hash, title: `Unknown token received (${t.symbol})`, detail: "Unsolicited tokens are often scam bait. Do not approve, sell or visit websites named in the token." });
      }
      // Address poisoning: sender mimics someone you paid before.
      const twin = [...outgoingCounterparties].find((k) => looksLikePoisoning(t.from, k));
      if (twin) {
        alerts.push({ id: `poison:${t.id}`, level: "danger", category: "poisoning", networkId: t.networkId, hash: t.hash, advanced: true, title: "Possible address-poisoning attempt", detail: `${t.from} looks like ${twin}, an address you sent to before. Never copy recipients from history; verify every character.` });
      }
    }

    if (owners.has(lc(t.from)) && t.direction !== "in") {
      if (t.type === "contract" && t.to && !seenContracts.has(lc(t.to)) && recent) {
        alerts.push({ id: `newc:${t.id}`, level: "info", category: "new_contract", networkId: t.networkId, hash: t.hash, title: "First interaction with a contract", detail: `First recorded call to ${t.to}${t.method ? ` (${t.method})` : ""}. Make sure you trust the app that requested it.` });
      }
      if (t.to) {
        if (t.type === "contract" || t.type === "approve") seenContracts.add(lc(t.to));
        else outgoingCounterparties.add(lc(t.to));
      }
      if ((t.type === "send" || t.type === "swap") && t.status !== "failed") {
        const key = `${t.networkId}:${lc(t.tokenAddress) || "native"}`;
        const v = Number(t.value) / 10 ** t.decimals;
        const prev = outByAsset.get(key) ?? [];
        if (prev.length >= 3 && v > 0 && v > 5 * median(prev) && recent) {
          alerts.push({ id: `unusual:${t.id}`, level: "warning", category: "unusual_transfer", networkId: t.networkId, hash: t.hash, advanced: true, title: `Unusually large ${t.symbol} transfer`, detail: `This transfer is over 5× your typical ${t.symbol} transfer. If you did not make it, your wallet may be compromised.` });
        }
        outByAsset.set(key, [...prev, v]);
      }
    }
  }

  const rank: Record<AlertLevel, number> = { danger: 0, warning: 1, info: 2 };
  const byId = new Map<string, WalletAlert>();
  for (const a of alerts) {
    byId.delete(a.id);
    byId.set(a.id, a);
  }
  const unique = [...byId.values()];
  return unique.sort((a, b) => rank[a.level] - rank[b.level]);
}
