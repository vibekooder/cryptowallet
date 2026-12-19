import { describe, expect, it } from "vitest";
import { deriveBtc, deriveEvm, EVM_PATH } from "@/lib/wallet/derivation";
import {
  describeMnemonicError,
  generateMnemonic,
  isValidMnemonic,
  normalizeMnemonic,
  pickVerificationIndices,
  seedFromMnemonic,
} from "@/lib/wallet/mnemonic";
import { checkPassword, decryptJson, encryptJson, WrongPasswordError } from "@/lib/wallet/crypto";

const ABANDON = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const HARDHAT = "test test test test test test test test test test test junk";

describe("wallet generation", () => {
  it("generates valid 12 and 24 word BIP39 phrases", () => {
    const m12 = generateMnemonic(128);
    const m24 = generateMnemonic(256);
    expect(m12.split(" ")).toHaveLength(12);
    expect(m24.split(" ")).toHaveLength(24);
    expect(isValidMnemonic(m12)).toBe(true);
    expect(isValidMnemonic(m24)).toBe(true);
  });

  it("never repeats a phrase (CSPRNG sanity check)", () => {
    const set = new Set(Array.from({ length: 50 }, () => generateMnemonic()));
    expect(set.size).toBe(50);
  });
});

describe("recovery phrase validation", () => {
  it("accepts messy whitespace and capitals", () => {
    expect(isValidMnemonic(`  ${ABANDON.toUpperCase().replace(/ /g, "   ")}\n`)).toBe(true);
    expect(normalizeMnemonic(" A  b ")).toBe("a b");
  });
  it("rejects bad checksum, unknown words and wrong length", () => {
    expect(isValidMnemonic(ABANDON.replace("about", "abandon"))).toBe(false);
    expect(describeMnemonicError(ABANDON.replace("about", "abandon"))).toMatch(/checksum/i);
    expect(describeMnemonicError(ABANDON.replace("about", "bitcoinz"))).toMatch(/not in the BIP39/);
    expect(describeMnemonicError("abandon abandon")).toMatch(/12, 15, 18, 21 or 24/);
  });
  it("picks distinct verification positions", () => {
    for (let i = 0; i < 20; i++) {
      const idx = pickVerificationIndices(12, 3);
      expect(new Set(idx).size).toBe(3);
      idx.forEach((x) => expect(x).toBeGreaterThanOrEqual(0));
      idx.forEach((x) => expect(x).toBeLessThan(12));
    }
  });
});

describe("address derivation (BIP32/BIP44/BIP84 vectors)", () => {
  it("derives the standard EVM addresses (m/44'/60'/0'/0/i)", async () => {
    const seed = await seedFromMnemonic(HARDHAT);
    expect(deriveEvm(seed, 0).address).toBe("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
    expect(deriveEvm(seed, 1).address).toBe("0x70997970C51812dc3A010C7d01b50e0d17dc79C8");
    expect(deriveEvm(seed, 0).path).toBe(EVM_PATH(0));
    const seed2 = await seedFromMnemonic(ABANDON);
    expect(deriveEvm(seed2, 0).address).toBe("0x9858EfFD232B4033E47d90003D41EC34EcaEda94");
  });

  it("derives BIP84 native SegWit Bitcoin addresses (official vectors)", async () => {
    const seed = await seedFromMnemonic(ABANDON);
    expect(deriveBtc(seed, 0, "mainnet").address).toBe("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
    expect(deriveBtc(seed, 1, "mainnet").address).toBe("bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g");
    expect(deriveBtc(seed, 0, "testnet").address).toBe("tb1q6rz28mcfaxtmd6v789l9rrlrusdprr9pqcpvkl");
    expect(deriveBtc(seed, 0, "mainnet").path).toBe("m/84'/0'/0'/0/0");
  });

  it("applies the optional BIP39 passphrase", async () => {
    const a = deriveEvm(await seedFromMnemonic(ABANDON), 0).address;
    const b = deriveEvm(await seedFromMnemonic(ABANDON, "TREZOR"), 0).address;
    expect(a).not.toBe(b);
  });

  it("rejects invalid indices", async () => {
    const seed = await seedFromMnemonic(ABANDON);
    expect(() => deriveEvm(seed, -1)).toThrow();
    expect(() => deriveEvm(seed, 2 ** 31)).toThrow();
  });
});

describe("vault encryption", () => {
  it("round-trips and rejects a wrong password", async () => {
    const blob = await encryptJson({ secret: ABANDON }, "correct horse battery", 10_000);
    expect(JSON.stringify(blob)).not.toContain("abandon");
    expect(await decryptJson(blob, "correct horse battery")).toEqual({ secret: ABANDON });
    await expect(decryptJson(blob, "wrong password!")).rejects.toBeInstanceOf(WrongPasswordError);
  });
  it("detects tampering (AES-GCM authentication)", async () => {
    const blob = await encryptJson({ a: 1 }, "pw-1234567890", 10_000);
    const bytes = atob(blob.ciphertext).split("");
    bytes[0] = String.fromCharCode(bytes[0].charCodeAt(0) ^ 1);
    await expect(decryptJson({ ...blob, ciphertext: btoa(bytes.join("")) }, "pw-1234567890")).rejects.toThrow();
  });
  it("uses fresh salt and IV each time", async () => {
    const a = await encryptJson({ a: 1 }, "pw-1234567890", 1000);
    const b = await encryptJson({ a: 1 }, "pw-1234567890", 1000);
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
  });
  it("enforces password rules", () => {
    expect(checkPassword("short").ok).toBe(false);
    expect(checkPassword("mypassword123").ok).toBe(false);
    expect(checkPassword("Tangerine-Orbit-42").ok).toBe(true);
  });
});
