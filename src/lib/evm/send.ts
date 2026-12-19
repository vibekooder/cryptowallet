/**
 * EVM transfers: build → estimate fees → check funds → sign locally → broadcast → track.
 *
 * All functions take a viem PublicClient so they work against the app's RPC proxy
 * in the browser and against a local Anvil node in integration tests.
 */
import {
  BaseError,
  ContractFunctionRevertedError,
  encodeFunctionData,
  erc20Abi,
  formatUnits,
  InsufficientFundsError,
  type Hex,
  type PublicClient,
  type TransactionSerializable,
} from "viem";
import type { LocalAccount } from "viem/accounts";

export interface TransferRequest {
  from: `0x${string}`;
  to: `0x${string}`;
  /** Amount in base units. */
  amount: bigint;
  /** ERC-20 contract; undefined for the native asset. */
  token?: { address: `0x${string}`; decimals: number; symbol: string };
}

export type FeeSpeed = "slow" | "normal" | "fast";

export interface PreparedTx {
  chainId: number;
  request: TransactionSerializable & { from: `0x${string}` };
  gas: bigint;
  /** Worst-case fee: gas × maxFeePerGas (what must be available). */
  maxFee: bigint;
  /** Likely fee: gas × (baseFee + priority fee). */
  estimatedFee: bigint;
  type: "eip1559" | "legacy";
}

export class WalletTxError extends Error {
  constructor(
    public code:
      | "INSUFFICIENT_FUNDS"
      | "INSUFFICIENT_TOKEN"
      | "INSUFFICIENT_GAS"
      | "INVALID_AMOUNT"
      | "ESTIMATION_FAILED"
      | "REJECTED_BY_NODE"
      | "NETWORK",
    message: string,
  ) {
    super(message);
    this.name = "WalletTxError";
  }
}

const SPEED_MULTIPLIER: Record<FeeSpeed, bigint> = { slow: 90n, normal: 100n, fast: 125n };

export function buildCall(req: TransferRequest): { to: `0x${string}`; value: bigint; data?: Hex } {
  if (req.amount <= 0n) throw new WalletTxError("INVALID_AMOUNT", "Enter an amount greater than zero.");
  if (!req.token) return { to: req.to, value: req.amount };
  return {
    to: req.token.address,
    value: 0n,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [req.to, req.amount] }),
  };
}

/** Estimates gas and fees for an arbitrary call (used by send, swap and dApp requests). */
export async function prepareCall(
  client: PublicClient,
  call: { from: `0x${string}`; to: `0x${string}`; value?: bigint; data?: Hex; gas?: bigint },
  speed: FeeSpeed = "normal",
): Promise<PreparedTx> {
  const chainId = await client.getChainId();
  let gas: bigint;
  try {
    gas = call.gas ?? (await client.estimateGas({ account: call.from, to: call.to, value: call.value, data: call.data }));
  } catch (e) {
    throw mapError(e, "ESTIMATION_FAILED");
  }
  // 20% headroom for state changes between estimate and inclusion (not for plain transfers).
  if (!call.gas && call.data) gas = (gas * 120n) / 100n;

  const nonce = await client.getTransactionCount({ address: call.from, blockTag: "pending" });
  const block = await client.getBlock({ blockTag: "latest" }).catch(() => null);
  const mult = SPEED_MULTIPLIER[speed];

  if (block?.baseFeePerGas != null) {
    const fees = await client.estimateFeesPerGas({ type: "eip1559", chain: null });
    const priority = (fees.maxPriorityFeePerGas * mult) / 100n;
    const maxFeePerGas = block.baseFeePerGas * 2n + priority;
    return {
      chainId,
      type: "eip1559",
      gas,
      maxFee: gas * maxFeePerGas,
      estimatedFee: gas * (block.baseFeePerGas + priority),
      request: { chainId, from: call.from, to: call.to, value: call.value ?? 0n, data: call.data, gas, nonce, maxFeePerGas, maxPriorityFeePerGas: priority, type: "eip1559" },
    };
  }
  const gasPrice = ((await client.getGasPrice()) * mult) / 100n;
  return {
    chainId,
    type: "legacy",
    gas,
    maxFee: gas * gasPrice,
    estimatedFee: gas * gasPrice,
    request: { chainId, from: call.from, to: call.to, value: call.value ?? 0n, data: call.data, gas, nonce, gasPrice, type: "legacy" },
  };
}

/** Builds, estimates and verifies the sender can pay for a transfer. */
export async function prepareTransfer(client: PublicClient, req: TransferRequest, speed: FeeSpeed = "normal", nativeSymbol = "ETH"): Promise<PreparedTx> {
  const native = await client.getBalance({ address: req.from });
  if (req.token) {
    const bal = await client.readContract({ address: req.token.address, abi: erc20Abi, functionName: "balanceOf", args: [req.from] });
    if (bal < req.amount) {
      throw new WalletTxError(
        "INSUFFICIENT_TOKEN",
        `Insufficient ${req.token.symbol}: you have ${formatUnits(bal, req.token.decimals)}, need ${formatUnits(req.amount, req.token.decimals)}.`,
      );
    }
  } else if (native < req.amount) {
    throw new WalletTxError("INSUFFICIENT_FUNDS", `Insufficient ${nativeSymbol}: you have ${formatUnits(native, 18)}, need ${formatUnits(req.amount, 18)} plus network fee.`);
  }
  const prepared = await prepareCall(client, { from: req.from, ...buildCall(req) }, speed);
  const needed = prepared.maxFee + (req.token ? 0n : req.amount);
  if (native < needed) {
    throw new WalletTxError(
      req.token ? "INSUFFICIENT_GAS" : "INSUFFICIENT_FUNDS",
      req.token
        ? `Not enough ${nativeSymbol} to pay the network fee (up to ${formatUnits(prepared.maxFee, 18)} ${nativeSymbol}).`
        : `Insufficient ${nativeSymbol} for amount plus network fee (up to ${formatUnits(prepared.maxFee, 18)} ${nativeSymbol}). Use “Max” to send everything minus fees.`,
    );
  }
  return prepared;
}

/** Largest native amount sendable after reserving the worst-case fee for a plain transfer. */
export async function maxNativeSendable(client: PublicClient, from: `0x${string}`, to: `0x${string}`, speed: FeeSpeed = "normal"): Promise<bigint> {
  const bal = await client.getBalance({ address: from });
  if (bal === 0n) return 0n;
  const p = await prepareCall(client, { from, to, value: 1n }, speed);
  const max = bal - p.maxFee;
  return max > 0n ? max : 0n;
}

/** Signs locally with the given account. The private key never leaves this process. */
export async function signPrepared(account: LocalAccount, prepared: PreparedTx): Promise<Hex> {
  if (account.address.toLowerCase() !== prepared.request.from.toLowerCase()) throw new Error("Signer does not match sender");
  // `from` is not part of the serialized transaction.
  const { from: _from, ...tx } = prepared.request;
  void _from;
  return account.signTransaction(tx as TransactionSerializable);
}

export async function broadcast(client: PublicClient, signed: Hex): Promise<Hex> {
  try {
    return await client.sendRawTransaction({ serializedTransaction: signed });
  } catch (e) {
    throw mapError(e, "REJECTED_BY_NODE");
  }
}

export type TxStatus = "pending" | "confirmed" | "failed" | "not_found";

export async function getTxStatus(client: PublicClient, hash: Hex): Promise<{ status: TxStatus; blockNumber?: bigint; gasUsed?: bigint }> {
  try {
    const r = await client.getTransactionReceipt({ hash });
    return { status: r.status === "success" ? "confirmed" : "failed", blockNumber: r.blockNumber, gasUsed: r.gasUsed };
  } catch (e) {
    if (e instanceof BaseError && e.name === "TransactionReceiptNotFoundError") {
      const tx = await client.getTransaction({ hash }).catch(() => null);
      return { status: tx ? "pending" : "not_found" };
    }
    throw mapError(e, "NETWORK");
  }
}

function mapError(e: unknown, fallback: WalletTxError["code"]): WalletTxError {
  if (e instanceof WalletTxError) return e;
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof InsufficientFundsError)) return new WalletTxError("INSUFFICIENT_FUNDS", "Insufficient funds for amount plus network fee.");
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (revert) return new WalletTxError("ESTIMATION_FAILED", `The transaction would fail: ${revert.reason ?? revert.shortMessage}`);
    const msg = e.details || e.shortMessage;
    if (/insufficient funds/i.test(msg)) return new WalletTxError("INSUFFICIENT_FUNDS", "Insufficient funds for amount plus network fee.");
    if (/nonce too low|already known/i.test(msg)) return new WalletTxError("REJECTED_BY_NODE", "This transaction was already submitted (nonce already used).");
    if (/execution reverted/i.test(msg)) return new WalletTxError("ESTIMATION_FAILED", "The transaction would fail on-chain (execution reverted). It was not sent.");
    if (/fetch|timeout|HTTP request failed|429|503/i.test(msg)) return new WalletTxError("NETWORK", "The network is not responding. Try again in a moment.");
    return new WalletTxError(fallback, e.shortMessage);
  }
  return new WalletTxError(fallback, e instanceof Error ? e.message : "Unknown error");
}
