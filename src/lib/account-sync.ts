import { BRAND } from "@/lib/brand";
import { createSiweMessage } from "viem/siwe";
import { api } from "./api-client";
import { getEvmSigner } from "./wallet/keyring";
import type { Account } from "./wallet/types";
import type { KeyringSnapshot } from "./wallet/keyring";

/** Sign-In with Ethereum: the signature proves address ownership; no secret leaves the device. */
export async function signIn(account: Account) {
  const { nonce } = await api<{ nonce: string }>("/api/auth/nonce", { method: "POST", body: {} });
  const message = createSiweMessage({
    domain: window.location.host,
    address: account.evmAddress,
    statement: `Sign in to ${BRAND.name} to sync non-sensitive wallet preferences. This does not authorize any transaction.`,
    uri: window.location.origin,
    version: "1",
    chainId: 1,
    nonce,
    issuedAt: new Date(),
    expirationTime: new Date(Date.now() + 10 * 60_000),
  });
  const signer = await getEvmSigner(account.id);
  const signature = await signer.signMessage({ message });
  return api<{ user: { id: string; address: string } }>("/api/auth/verify", { method: "POST", body: { message, signature } });
}

/** Uploads PUBLIC metadata only: labels, addresses and derivation paths. */
export async function syncWallets(k: KeyringSnapshot) {
  const wallets = k.wallets.map((w) => ({
    localId: w.id,
    label: w.label,
    kind: w.kind,
    accounts: k.accounts
      .filter((a) => a.walletId === w.id)
      .flatMap((a) => [
        { chainFamily: "evm" as const, address: a.evmAddress, derivationPath: a.evmPath, label: a.label, index: a.index },
        ...(a.btc ? [{ chainFamily: "btc" as const, address: a.btc.mainnet, derivationPath: a.btc.mainnetPath, label: a.label, index: a.index }] : []),
      ]),
  }));
  return api<{ ok: true; synced: number }>("/api/me/wallets", { method: "PUT", body: { wallets } });
}
