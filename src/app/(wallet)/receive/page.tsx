"use client";
import { ExternalLink } from "lucide-react";
import QRCode from "qrcode";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";
import { CopyButton, NetworkSelect, PageHeader } from "@/components/wallet/common";
import { addressFor, tokensFor } from "@/hooks/use-portfolio";
import { useActiveNetworks, usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { explorerAddressUrl } from "@/lib/chains/registry";

export default function Receive() {
  const account = useSelectedAccount();
  const networks = useActiveNetworks();
  const prefs = usePrefs();
  const [netId, setNetId] = useState(networks[0]?.id ?? "");
  const network = networks.find((n) => n.id === netId) ?? networks[0];
  const address = account && network ? addressFor(account, network) : null;
  const uri = address && network ? (network.family === "btc" ? `bitcoin:${address}` : `ethereum:${address}@${network.chainId}`) : null;
  const { data: qr } = useQuery({
    queryKey: ["qr", uri],
    queryFn: () => QRCode.toDataURL(uri!, { margin: 1, width: 480, errorCorrectionLevel: "M", color: { dark: "#111114", light: "#ffffff" } }),
    enabled: Boolean(uri),
    staleTime: Infinity,
  });

  if (!account || !network) return null;
  const tokens = tokensFor(network, prefs.customTokens);
  const explorer = address ? explorerAddressUrl(network, address) : null;
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Receive" description="Share your address only for the network shown. Sending on the wrong network can lose funds." />
      <div className="space-y-5">
        <NetworkSelect networks={networks} value={network.id} onChange={setNetId} />
        <Card>
          <CardContent className="flex flex-col items-center gap-5 p-6">
            {address ? (
              <>
                <div className="rounded-2xl border bg-white p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- data: URL QR code, nothing to optimize */}
                  {qr ? <img src={qr} alt={`QR code for your ${network.name} address`} className="size-52" /> : <div className="size-52" />}
                </div>
                <div className="w-full text-center">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Your {network.name} address</p>
                  <p className="mt-2 break-all font-mono text-[15px]" data-testid="receive-address">{address}</p>
                  <div className="mt-3 flex justify-center gap-2">
                    <CopyButton value={address} label="Copy address" />
                    {explorer && (
                      <a href={explorer} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
                        Explorer <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <Notice tone="warning">Bitcoin needs a wallet created from a recovery phrase. This account was imported from a private key.</Notice>
            )}
          </CardContent>
        </Card>
        {address && (
          <Card>
            <CardContent className="space-y-3 p-5 text-sm">
              <p className="font-medium">Deposit information</p>
              {network.family === "evm" ? (
                <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
                  <li>Accepts {network.nativeSymbol} and ERC-20 tokens on <span className="text-foreground">{network.name}</span> (chain ID {network.chainId}){tokens.length ? `, e.g. ${tokens.map((t) => t.symbol).join(", ")}` : ""}.</li>
                  <li>The same 0x address exists on every EVM network, but balances are separate. Funds sent on another network will appear there, not here.</li>
                  <li>Never send Bitcoin or assets from non-EVM chains to this address.</li>
                </ul>
              ) : (
                <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
                  <li>Accepts {network.isTestnet ? "testnet4 bitcoin only (tb1… address)" : "bitcoin (BTC) on the Bitcoin network only"}.</li>
                  <li>Native SegWit (BIP84) address. Do not send tokens from Ethereum or other chains here.</li>
                  <li>Deposits are spendable after confirmation; unconfirmed amounts are shown as pending.</li>
                </ul>
              )}
              {network.isTestnet && network.faucet && (
                <p className="pt-1">
                  Need test funds? <a className="text-accent-ink underline" href={network.faucet} target="_blank" rel="noopener noreferrer">Open the {network.shortName} faucet</a>.
                  {tokens.some((t) => t.faucet) && <> Test USDC: <a className="text-accent-ink underline" href="https://faucet.circle.com" target="_blank" rel="noopener noreferrer">Circle faucet</a>.</>}
                </p>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
