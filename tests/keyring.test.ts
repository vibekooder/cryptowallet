import { beforeEach, describe, expect, it } from "vitest";
import * as kr from "@/lib/wallet/keyring";
import { loadEncryptedVault } from "@/lib/wallet/storage";

const HARDHAT = "test test test test test test test test test test test junk";
const PW = "Correct-Horse-42!";

describe("keyring (encrypted local vault)", () => {
  beforeEach(async () => {
    await kr.resetDevice();
  });

  it("imports a recovery phrase, persists only ciphertext, and derives accounts", async () => {
    await kr.createVault(PW, { kind: "mnemonic", mnemonic: HARDHAT, backedUp: true });
    const blob = await loadEncryptedVault();
    expect(JSON.stringify(blob)).not.toContain("junk");
    const s = kr.getSnapshot();
    expect(s.status).toBe("unlocked");
    expect(s.accounts[0].evmAddress).toBe("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
    expect(s.accounts[0].btc?.mainnet).toMatch(/^bc1q/);
    expect(s.accounts[0].btc?.testnet).toMatch(/^tb1q/);
  });

  it("supports multiple accounts and wallets, including private-key imports", async () => {
    await kr.createVault(PW, { kind: "mnemonic", mnemonic: HARDHAT, backedUp: true });
    const w = kr.getSnapshot().wallets[0].id;
    await kr.addAccount(w);
    expect(kr.getSnapshot().accounts[1].evmAddress).toBe("0x70997970C51812dc3A010C7d01b50e0d17dc79C8");
    await kr.addWallet({ kind: "privateKey", privateKey: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" });
    const s = kr.getSnapshot();
    expect(s.wallets).toHaveLength(2);
    expect(s.accounts.at(-1)!.evmAddress).toBe("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC");
    expect(s.accounts.at(-1)!.btc).toBeNull();
    await expect(kr.addWallet({ kind: "mnemonic", mnemonic: HARDHAT, backedUp: true })).rejects.toThrow(/already imported/);
  });

  it("locks (wiping secrets) and unlocks with the right password only", async () => {
    await kr.createVault(PW, { kind: "mnemonic", mnemonic: HARDHAT, backedUp: false });
    kr.lock();
    expect(kr.getSnapshot().status).toBe("locked");
    expect(kr.getSnapshot().accounts).toHaveLength(0);
    await expect(kr.getEvmSigner("x:0")).rejects.toThrow(/locked/);
    await expect(kr.unlock("wrong-password")).rejects.toThrow(/Incorrect password/);
    await kr.unlock(PW);
    expect(kr.getSnapshot().status).toBe("unlocked");
  });

  it("throttles repeated wrong passwords", async () => {
    await kr.createVault(PW, { kind: "mnemonic", mnemonic: HARDHAT, backedUp: true });
    kr.lock();
    for (let i = 0; i < 4; i++) await expect(kr.unlock("nope-nope-nope")).rejects.toThrow(/Incorrect/);
    await expect(kr.unlock("nope-nope-nope")).rejects.toBeInstanceOf(kr.UnlockThrottledError);
    await expect(kr.unlock(PW)).rejects.toBeInstanceOf(kr.UnlockThrottledError);
  });

  it("signs messages locally with the derived key", async () => {
    await kr.createVault(PW, { kind: "mnemonic", mnemonic: HARDHAT, backedUp: true });
    const signer = await kr.getEvmSigner(kr.getSnapshot().accounts[0].id);
    const sig = await signer.signMessage({ message: "hello" });
    const { verifyMessage } = await import("viem");
    expect(await verifyMessage({ address: signer.address, message: "hello", signature: sig })).toBe(true);
  });

  it("requires the password to reveal secrets and supports password change", async () => {
    await kr.createVault(PW, { kind: "mnemonic", mnemonic: HARDHAT, backedUp: true });
    const id = kr.getSnapshot().wallets[0].id;
    await expect(kr.revealSecret(id, "bad-password-1")).rejects.toThrow();
    expect((await kr.revealSecret(id, PW)).value).toBe(HARDHAT);
    await kr.changePassword(PW, "New-Password-2025!");
    kr.lock();
    await expect(kr.unlock(PW)).rejects.toThrow();
    await kr.unlock("New-Password-2025!");
  });

  it("refuses invalid imports", async () => {
    await expect(kr.createVault(PW, { kind: "mnemonic", mnemonic: "abandon abandon abandon", backedUp: true })).rejects.toThrow(/Invalid recovery phrase/);
    await kr.resetDevice();
    expect(() => kr.normalizePrivateKey("0x1234")).toThrow(/64 hexadecimal/);
    expect(() => kr.normalizePrivateKey("0x" + "0".repeat(64))).toThrow();
  });
});

describe("duplicate detection", () => {
  it("refuses importing a private key already derived from a phrase", async () => {
    await kr.resetDevice();
    await kr.createVault(PW, { kind: "mnemonic", mnemonic: HARDHAT, backedUp: true });
    await kr.addAccount(kr.getSnapshot().wallets[0].id);
    await expect(kr.addWallet({ kind: "privateKey", privateKey: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" })).rejects.toThrow(/already in your wallet/);
  });
});
