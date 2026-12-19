import { privateKeyToAddress } from "viem/accounts";
import { deriveBtc, deriveEvm } from "./derivation";
import { seedFromMnemonic } from "./mnemonic";
import type { Account, WalletSecret } from "./types";

/** Derives the public account list for one wallet. Private keys are discarded. */
export async function deriveAccounts(wallet: WalletSecret, seedCache?: Map<string, Uint8Array>): Promise<Account[]> {
  if (wallet.kind === "privateKey") {
    return [
      {
        id: `${wallet.id}:0`,
        walletId: wallet.id,
        walletLabel: wallet.label,
        walletKind: wallet.kind,
        index: 0,
        label: wallet.label,
        evmAddress: privateKeyToAddress(wallet.privateKey),
        evmPath: null,
        btc: null,
      },
    ];
  }
  let seed = seedCache?.get(wallet.id);
  if (!seed) {
    seed = await seedFromMnemonic(wallet.mnemonic, wallet.passphrase);
    seedCache?.set(wallet.id, seed);
  }
  const out: Account[] = [];
  for (let i = 0; i < wallet.accountCount; i++) {
    const evm = deriveEvm(seed, i);
    const btcMain = deriveBtc(seed, i, "mainnet");
    const btcTest = deriveBtc(seed, i, "testnet");
    out.push({
      id: `${wallet.id}:${i}`,
      walletId: wallet.id,
      walletLabel: wallet.label,
      walletKind: wallet.kind,
      index: i,
      label: wallet.accountLabels[i] ?? `Account ${i + 1}`,
      evmAddress: evm.address,
      evmPath: evm.path,
      btc: { mainnet: btcMain.address, testnet: btcTest.address, mainnetPath: btcMain.path, testnetPath: btcTest.path },
    });
  }
  return out;
}
