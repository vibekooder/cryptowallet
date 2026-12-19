import { describe, expect, it } from "vitest";
import { encodeFunctionData, erc20Abi, erc721Abi, maxUint256, toHex } from "viem";
import { analyzePersonalMessage, analyzeTransaction, analyzeTypedData } from "@/lib/evm/risk";
import { checkEvmAddress } from "@/lib/evm/validation";
import { formatAmount, parseAmount } from "@/lib/util/format";

const A = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

describe("address validation", () => {
  it("accepts checksummed and lowercase addresses", () => {
    expect(checkEvmAddress(A)).toMatchObject({ ok: true, address: A });
    expect(checkEvmAddress(A.toLowerCase())).toMatchObject({ ok: true, address: A });
  });
  it("rejects bad checksums, lengths, characters and the zero address", () => {
    expect(checkEvmAddress(A.replace("F", "f").replace("d6", "D6"))).toMatchObject({ ok: false, error: expect.stringMatching(/Checksum/) });
    expect(checkEvmAddress("0x1234")).toMatchObject({ ok: false, error: expect.stringMatching(/42 characters/) });
    expect(checkEvmAddress("0x" + "g".repeat(40))).toMatchObject({ ok: false });
    expect(checkEvmAddress("0x" + "0".repeat(40))).toMatchObject({ ok: false, error: expect.stringMatching(/burns/) });
    expect(checkEvmAddress("")).toMatchObject({ ok: false });
  });
  it("explains cross-chain mistakes", () => {
    expect(checkEvmAddress("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu")).toMatchObject({ ok: false, error: expect.stringMatching(/Bitcoin/) });
    expect(checkEvmAddress("tb1q6rz28mcfaxtmd6v789l9rrlrusdprr9pqcpvkl")).toMatchObject({ ok: false, error: expect.stringMatching(/Bitcoin/) });
    expect(checkEvmAddress("vitalik.eth")).toMatchObject({ ok: false, error: expect.stringMatching(/ENS/) });
  });
  it("warns when sending to yourself", () => {
    expect(checkEvmAddress(A, { self: A.toLowerCase() })).toMatchObject({ ok: true, warning: expect.any(String) });
  });
});

describe("amount parsing", () => {
  it("parses decimals exactly and rejects too many decimals", () => {
    expect(parseAmount("1.5", 6)).toBe(1_500_000n);
    expect(parseAmount("0,25", 18)).toBe(250000000000000000n);
    expect(parseAmount("1.1234567", 6)).toBeNull();
    expect(parseAmount("abc", 6)).toBeNull();
    expect(parseAmount("-1", 6)).toBeNull();
  });
  it("never displays a tiny balance as zero", () => {
    expect(formatAmount(1n, 18)).toMatch(/^</);
    expect(formatAmount(1234567890000000000000n, 18)).toBe("1,234.56789");
  });
});

describe("malicious request detection", () => {
  const spender = "0x000000000000000000000000000000000000dEaD";
  it("flags unlimited ERC-20 approvals as dangerous", () => {
    const data = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, maxUint256] });
    const r = analyzeTransaction({ to: A, data });
    expect(r.kind).toBe("erc20_approve");
    expect(r.findings[0]).toMatchObject({ level: "danger", title: /Unlimited/ });
  });
  it("flags setApprovalForAll", () => {
    const data = encodeFunctionData({ abi: erc721Abi, functionName: "setApprovalForAll", args: [spender, true] });
    expect(analyzeTransaction({ to: A, data }).findings.some((f) => f.level === "danger")).toBe(true);
  });
  it("flags network mismatches", () => {
    expect(analyzeTransaction({ to: A, chainId: 1 }, { expectedChainId: 8453 }).findings[0].level).toBe("danger");
  });
  it("labels unknown calls as unverified", () => {
    expect(analyzeTransaction({ to: A, data: "0xdeadbeef" }).kind).toBe("contract_call");
  });
  it("flags EIP-2612 / Permit2 typed-data signatures", () => {
    const f = analyzeTypedData({ domain: { chainId: 1, name: "USD Coin" }, primaryType: "Permit", message: { spender } }, { expectedChainId: 1 });
    expect(f[0]).toMatchObject({ level: "danger", title: /permit/i });
    expect(analyzeTypedData({ domain: { chainId: 10 }, primaryType: "Mail" }, { expectedChainId: 1 })[0].level).toBe("danger");
  });
  it("decodes readable personal_sign messages and flags binary blobs", () => {
    expect(analyzePersonalMessage(toHex("Sign in to example.com")).text).toBe("Sign in to example.com");
    expect(analyzePersonalMessage(`0x${"ab".repeat(32)}`).findings[0].level).toBe("danger");
  });
});
