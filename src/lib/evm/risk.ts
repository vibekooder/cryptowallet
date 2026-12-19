/**
 * Transaction & signature request analysis.
 *
 * Decodes well-known calls and typed-data payloads and flags patterns commonly
 * used in drainer/phishing attacks. This is a heuristic safety net, not a
 * guarantee: unknown contract calls are shown as "unverified".
 */
import { decodeFunctionData, erc20Abi, erc721Abi, formatUnits, hexToBytes, maxUint256, parseAbi, type Hex } from "viem";

export type RiskLevel = "info" | "warning" | "danger";

export interface RiskFinding {
  level: RiskLevel;
  title: string;
  detail: string;
}

export interface DecodedCall {
  kind: "native_transfer" | "erc20_transfer" | "erc20_approve" | "erc20_transfer_from" | "set_approval_for_all" | "permit2" | "contract_call" | "contract_deploy";
  summary: string;
  findings: RiskFinding[];
}

const permit2Abi = parseAbi([
  "function approve(address token, address spender, uint160 amount, uint48 expiration)",
]);

const UNLIMITED_THRESHOLD = maxUint256 / 2n;

export function analyzeTransaction(tx: { to?: string | null; value?: bigint; data?: Hex | null; chainId?: number }, ctx: { expectedChainId?: number; nativeSymbol?: string } = {}): DecodedCall {
  const findings: RiskFinding[] = [];
  const sym = ctx.nativeSymbol ?? "ETH";
  if (ctx.expectedChainId && tx.chainId && tx.chainId !== ctx.expectedChainId) {
    findings.push({ level: "danger", title: "Network mismatch", detail: `The request targets chain ${tx.chainId}, but the session is on chain ${ctx.expectedChainId}.` });
  }
  if (!tx.to) {
    findings.push({ level: "warning", title: "Contract deployment", detail: "This transaction deploys a new contract." });
    return { kind: "contract_deploy", summary: "Deploy a contract", findings };
  }
  const data = tx.data && tx.data !== "0x" ? tx.data : null;
  if (!data) {
    return { kind: "native_transfer", summary: `Send ${formatUnits(tx.value ?? 0n, 18)} ${sym} to ${short(tx.to)}`, findings };
  }
  if (tx.value && tx.value > 0n) {
    findings.push({ level: "info", title: "Sends native funds", detail: `${formatUnits(tx.value, 18)} ${sym} will be sent to the contract.` });
  }
  try {
    const d = decodeFunctionData({ abi: erc20Abi, data });
    if (d.functionName === "approve") {
      const [spender, amount] = d.args as [string, bigint];
      const unlimited = amount >= UNLIMITED_THRESHOLD;
      findings.push(
        unlimited
          ? { level: "danger", title: "Unlimited token approval", detail: `${short(spender)} will be able to move ALL of this token from your account at any time, until revoked.` }
          : { level: "warning", title: "Token approval", detail: `${short(spender)} will be allowed to spend up to ${amount.toString()} base units of this token.` },
      );
      return { kind: "erc20_approve", summary: `Approve ${short(spender)} to spend ${unlimited ? "an unlimited amount of" : "tokens from"} ${short(tx.to)}`, findings };
    }
    if (d.functionName === "transfer") {
      const [to, amount] = d.args as [string, bigint];
      return { kind: "erc20_transfer", summary: `Transfer ${amount.toString()} base units of token ${short(tx.to)} to ${short(to)}`, findings };
    }
    if (d.functionName === "transferFrom") {
      const [from, to] = d.args as [string, string, bigint];
      findings.push({ level: "warning", title: "Moves tokens between accounts", detail: `Moves tokens from ${short(from)} to ${short(to)}.` });
      return { kind: "erc20_transfer_from", summary: "Token transferFrom", findings };
    }
  } catch {
    /* not ERC-20 */
  }
  try {
    const d = decodeFunctionData({ abi: erc721Abi, data });
    if (d.functionName === "setApprovalForAll") {
      const [operator, approved] = d.args as [string, boolean];
      if (approved) {
        findings.push({ level: "danger", title: "Approval for ALL NFTs in a collection", detail: `${short(operator)} will be able to transfer every NFT you own in collection ${short(tx.to)}. Drainers commonly request this.` });
      }
      return { kind: "set_approval_for_all", summary: `${approved ? "Grant" : "Revoke"} operator access for ${short(operator)}`, findings };
    }
  } catch {
    /* not ERC-721 */
  }
  try {
    const d = decodeFunctionData({ abi: permit2Abi, data });
    const [token, spender, amount] = d.args as [string, string, bigint, number];
    findings.push({ level: amount >= 2n ** 159n ? "danger" : "warning", title: "Permit2 allowance", detail: `${short(spender)} may spend token ${short(token)} via Permit2.` });
    return { kind: "permit2", summary: "Permit2 approval", findings };
  } catch {
    /* not permit2 */
  }
  findings.push({ level: "info", title: "Unverified contract interaction", detail: "This call could not be decoded. Only continue if you trust the site and expected this action." });
  return { kind: "contract_call", summary: `Call contract ${short(tx.to)} (method ${data.slice(0, 10)})`, findings };
}

/** Analyzes EIP-712 typed data for permit-style signatures that grant spending rights off-chain. */
export function analyzeTypedData(typed: { domain?: { chainId?: number | string | bigint; name?: string; verifyingContract?: string }; primaryType?: string; message?: Record<string, unknown> }, ctx: { expectedChainId?: number } = {}): RiskFinding[] {
  const out: RiskFinding[] = [];
  const pt = typed.primaryType ?? "";
  const domainChain = typed.domain?.chainId !== undefined ? Number(typed.domain.chainId) : undefined;
  if (ctx.expectedChainId && domainChain && domainChain !== ctx.expectedChainId) {
    out.push({ level: "danger", title: "Signature for a different network", detail: `Domain chain ${domainChain} differs from the active chain ${ctx.expectedChainId}.` });
  }
  if (/^Permit(Single|Batch|TransferFrom|BatchTransferFrom)?$/.test(pt) || /permit/i.test(pt)) {
    out.push({ level: "danger", title: "Off-chain token permit", detail: `Signing “${pt}” lets ${short(String(typed.message?.spender ?? (typed.message?.details as Record<string, unknown>)?.spender ?? "the spender"))} move your tokens without another confirmation. Only sign on sites you fully trust.` });
  }
  if (/Order|Listing/i.test(pt)) {
    out.push({ level: "warning", title: "Marketplace order", detail: "This signature can list or sell assets. Check price and items carefully." });
  }
  if (!out.length) out.push({ level: "info", title: "Typed data signature", detail: `Signing structured data (${pt || "unknown type"}) for ${typed.domain?.name ?? "an unnamed app"}.` });
  return out;
}

/** Decodes personal_sign payloads; flags hex blobs that may be disguised transaction hashes. */
export function analyzePersonalMessage(raw: Hex | string): { text: string; findings: RiskFinding[] } {
  const findings: RiskFinding[] = [];
  let text = raw;
  if (/^0x[0-9a-fA-F]*$/.test(raw)) {
    try {
      const bytes = hexToBytes(raw as Hex);
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (/^[\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]*$/.test(decoded)) text = decoded;
      else throw new Error("binary");
    } catch {
      findings.push({ level: "danger", title: "Unreadable message", detail: "The message is binary data. It could be a disguised transaction or permit. Do not sign unless you know exactly what it is." });
    }
  }
  return { text, findings };
}

export function short(addr: string) {
  return addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr;
}
