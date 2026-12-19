/** Decrypted vault contents. Only ever held in browser memory while unlocked. */
export interface MnemonicWalletSecret {
  id: string;
  kind: "mnemonic";
  label: string;
  mnemonic: string;
  /** Optional BIP39 passphrase ("25th word"). */
  passphrase?: string;
  /** Number of derived accounts (indices 0..accountCount-1). */
  accountCount: number;
  accountLabels: Record<number, string>;
  createdAt: number;
  /** User confirmed they backed up the phrase. */
  backedUp: boolean;
}

export interface PrivateKeyWalletSecret {
  id: string;
  kind: "privateKey";
  label: string;
  privateKey: `0x${string}`;
  createdAt: number;
}

export type WalletSecret = MnemonicWalletSecret | PrivateKeyWalletSecret;

export interface VaultContents {
  version: 1;
  wallets: WalletSecret[];
}

/** Public view of an account (safe to render, never contains keys). */
export interface Account {
  id: string; // `${walletId}:${index}`
  walletId: string;
  walletLabel: string;
  walletKind: WalletSecret["kind"];
  index: number;
  label: string;
  evmAddress: `0x${string}`;
  evmPath: string | null;
  /** Bitcoin addresses exist only for recovery-phrase wallets. */
  btc: { mainnet: string; testnet: string; mainnetPath: string; testnetPath: string } | null;
}
