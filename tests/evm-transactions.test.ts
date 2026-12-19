import { beforeAll, describe, expect, it } from "vitest";
import { erc20Abi, parseEther, parseUnits, parseTransaction, recoverTransactionAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { LOCAL_NETWORK, type TokenConfig } from "@/lib/chains/registry";
import { fetchEvmBalances } from "@/lib/evm/balances";
import { readTokenMetadata } from "@/lib/evm/erc20";
import { broadcast, getTxStatus, maxNativeSendable, prepareTransfer, signPrepared, WalletTxError } from "@/lib/evm/send";
import { deriveEvm } from "@/lib/wallet/derivation";
import { generateMnemonic, seedFromMnemonic } from "@/lib/wallet/mnemonic";
import { anvilUp, deployToken, fund, publicClient } from "./helpers/chain";

const up = await anvilUp();
const d = up ? describe : describe.skip;

d("EVM transactions against a local Anvil chain", () => {
  let alice: ReturnType<typeof privateKeyToAccount>;
  let bob: `0x${string}`;
  let token: TokenConfig;

  beforeAll(async () => {
    const seed = await seedFromMnemonic(generateMnemonic());
    alice = privateKeyToAccount(deriveEvm(seed, 0).privateKey);
    bob = deriveEvm(seed, 1).address;
    await fund(alice.address, "2");
    const addr = await deployToken(alice.address, parseUnits("1000", 6));
    token = { address: addr, symbol: "TUSD", name: "Test USD", decimals: 6 };
  });

  it("retrieves native and ERC-20 balances", async () => {
    const b = await fetchEvmBalances(publicClient, LOCAL_NETWORK, alice.address, [token]);
    expect(b[0].raw).toBe(parseEther("2"));
    expect(b[1].raw).toBe(parseUnits("1000", 6));
    expect(await readTokenMetadata(publicClient, token.address)).toEqual({ symbol: "TUSD", name: "Test USD", decimals: 6 });
  });

  it("signs locally and broadcasts a native transfer, then tracks it to confirmation", async () => {
    const prepared = await prepareTransfer(publicClient, { from: alice.address, to: bob, amount: parseEther("0.25") });
    expect(prepared.type).toBe("eip1559");
    expect(prepared.maxFee).toBeGreaterThan(0n);
    const signed = await signPrepared(alice, prepared);
    // The signature recovers to the sender and commits to the right chain.
    expect(await recoverTransactionAddress({ serializedTransaction: signed as `0x02${string}` })).toBe(alice.address);
    expect(parseTransaction(signed).chainId).toBe(31337);
    const hash = await broadcast(publicClient, signed);
    await publicClient.waitForTransactionReceipt({ hash });
    expect((await getTxStatus(publicClient, hash)).status).toBe("confirmed");
    expect(await publicClient.getBalance({ address: bob })).toBe(parseEther("0.25"));
  });

  it("transfers ERC-20 tokens", async () => {
    const prepared = await prepareTransfer(publicClient, { from: alice.address, to: bob, amount: parseUnits("12.5", 6), token });
    const hash = await broadcast(publicClient, await signPrepared(alice, prepared));
    await publicClient.waitForTransactionReceipt({ hash });
    const bal = await publicClient.readContract({ address: token.address, abi: erc20Abi, functionName: "balanceOf", args: [bob] });
    expect(bal).toBe(parseUnits("12.5", 6));
  });

  it("detects insufficient native funds before signing", async () => {
    await expect(prepareTransfer(publicClient, { from: alice.address, to: bob, amount: parseEther("50") })).rejects.toMatchObject({ code: "INSUFFICIENT_FUNDS" });
  });

  it("detects insufficient token balance", async () => {
    await expect(prepareTransfer(publicClient, { from: alice.address, to: bob, amount: parseUnits("5000", 6), token })).rejects.toMatchObject({ code: "INSUFFICIENT_TOKEN" });
  });

  it("detects missing gas for token transfers", async () => {
    // bob holds tokens but almost no ETH relative to a forced high fee is hard to force; use an empty account with tokens.
    const empty = privateKeyToAccount("0x" + "11".repeat(32) as `0x${string}`);
    const prep = await prepareTransfer(publicClient, { from: alice.address, to: empty.address, amount: parseUnits("1", 6), token });
    await publicClient.waitForTransactionReceipt({ hash: await broadcast(publicClient, await signPrepared(alice, prep)) });
    await expect(prepareTransfer(publicClient, { from: empty.address, to: bob, amount: parseUnits("1", 6), token })).rejects.toMatchObject({ code: "INSUFFICIENT_GAS" });
  });

  it("rejects zero amounts", async () => {
    await expect(prepareTransfer(publicClient, { from: alice.address, to: bob, amount: 0n })).rejects.toBeInstanceOf(WalletTxError);
  });

  it("computes a max sendable amount that actually goes through", async () => {
    const max = await maxNativeSendable(publicClient, alice.address, bob);
    expect(max).toBeGreaterThan(0n);
    const prepared = await prepareTransfer(publicClient, { from: alice.address, to: bob, amount: max });
    const hash = await broadcast(publicClient, await signPrepared(alice, prepared));
    const r = await publicClient.waitForTransactionReceipt({ hash });
    expect(r.status).toBe("success");
    expect(await publicClient.getBalance({ address: alice.address })).toBeLessThan(parseEther("0.001"));
  });

  it("reports unknown transactions as not found and refuses a replayed nonce", async () => {
    expect((await getTxStatus(publicClient, `0x${"ab".repeat(32)}`)).status).toBe("not_found");
    await fund(alice.address, "1");
    const prepared = await prepareTransfer(publicClient, { from: alice.address, to: bob, amount: 1000n });
    const signed = await signPrepared(alice, prepared);
    await publicClient.waitForTransactionReceipt({ hash: await broadcast(publicClient, signed) });
    await expect(broadcast(publicClient, signed)).rejects.toBeInstanceOf(WalletTxError);
  });

  it("refuses to sign with a key that does not match the sender", async () => {
    const prepared = await prepareTransfer(publicClient, { from: alice.address, to: bob, amount: 1000n });
    const other = privateKeyToAccount(`0x${"22".repeat(32)}`);
    await expect(signPrepared(other, prepared)).rejects.toThrow(/does not match/);
  });
});
