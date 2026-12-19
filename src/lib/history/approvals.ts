import { decodeFunctionData, erc20Abi, erc721Abi, parseAbi, type Hex } from "viem";

/** Token permission granted by a transaction, decoded from its calldata. */
export interface ApprovalCall {
  kind: "erc20" | "all";
  token: string;
  spender: string;
  /** Base units (erc20) — "max" style values kept as decimal strings. */
  amount?: string;
  approved?: boolean;
}

const increaseAbi = parseAbi(["function increaseAllowance(address spender, uint256 addedValue)"]);

/** Decodes approve / increaseAllowance / setApprovalForAll calls; null for anything else. */
export function decodeApproval(to: string | null | undefined, input: string | null | undefined): ApprovalCall | null {
  if (!to || !input || input.length < 10) return null;
  const sel = input.slice(0, 10).toLowerCase();
  try {
    if (sel === "0x095ea7b3") {
      const d = decodeFunctionData({ abi: erc20Abi, data: input as Hex });
      const [spender, amount] = d.args as [string, bigint];
      return { kind: "erc20", token: to, spender, amount: amount.toString() };
    }
    if (sel === "0x39509351") {
      const d = decodeFunctionData({ abi: increaseAbi, data: input as Hex });
      const [spender, amount] = d.args as [string, bigint];
      return { kind: "erc20", token: to, spender, amount: amount.toString() };
    }
    if (sel === "0xa22cb465") {
      const d = decodeFunctionData({ abi: erc721Abi, data: input as Hex });
      const [operator, approved] = d.args as [string, boolean];
      return { kind: "all", token: to, spender: operator, approved };
    }
  } catch {
    return null;
  }
  return null;
}
