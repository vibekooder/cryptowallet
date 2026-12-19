import type { ApprovalCall } from "./approvals";

export interface HistoryItem {
  id: string;
  networkId: string;
  hash: string;
  from: string;
  to: string;
  direction: "in" | "out" | "self";
  type: "send" | "receive" | "contract" | "swap" | "approve";
  method?: string;
  /** Base units as a decimal string. */
  value: string;
  symbol: string;
  decimals: number;
  tokenAddress?: string;
  /** ms since epoch; 0 when not yet mined. */
  timestamp: number;
  status: "pending" | "confirmed" | "failed" | "dropped";
  blockNumber?: number;
  fee?: string;
  /** Decoded token permission (approve / setApprovalForAll), when this transaction granted one. */
  approval?: ApprovalCall;
  /** True for entries recorded locally by this app (not yet seen by the indexer). */
  local?: boolean;
}

export interface HistoryResult {
  available: boolean;
  source?: string;
  reason?: string;
  items: HistoryItem[];
}
