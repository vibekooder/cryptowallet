"use client";
import { useQueries } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { NetworkDot } from "@/components/brand";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, Notice, Switch } from "@/components/ui/misc";
import { PageHeader } from "@/components/wallet/common";
import { usePrefs } from "@/hooks/use-stores";
import { allNetworks, type Network } from "@/lib/chains/registry";
import { publicClientFor } from "@/lib/evm/client";
import { btcClient } from "@/hooks/use-portfolio";
import { prefsStore } from "@/lib/state/prefs";

/** Live health check: latest block height and latency through the RPC proxy. */
async function probe(n: Network) {
  const t0 = performance.now();
  if (n.family === "evm") {
    const block = await publicClientFor(n).getBlockNumber();
    return { height: Number(block), ms: Math.round(performance.now() - t0) };
  }
  const fees = await btcClient(n.btcNetwork).feeEstimates();
  return { height: null, ms: Math.round(performance.now() - t0), fee: fees["6"] };
}

export default function Networks() {
  const prefs = usePrefs();
  const list = allNetworks().filter((n) => n.isTestnet === prefs.testnetMode);
  const health = useQueries({ queries: list.map((n) => ({ queryKey: ["probe", n.id], queryFn: () => probe(n), retry: 0, refetchInterval: 60_000, enabled: !prefs.hiddenNetworks.includes(n.id) })) });
  return (
    <div className="space-y-6">
      <PageHeader title="Networks" description="Choose which networks appear across your wallet. Connectivity is checked live." />
      <Card>
        <CardContent className="flex items-center justify-between gap-4 p-5">
          <div>
            <p className="font-medium">Testnet mode</p>
            <p className="text-sm text-muted-foreground">Show test networks only. Test assets have no value — ideal for learning and development.</p>
          </div>
          <Switch checked={prefs.testnetMode} onCheckedChange={(v) => prefsStore.set({ testnetMode: v })} aria-label="Testnet mode" />
        </CardContent>
      </Card>
      {!prefs.testnetMode && <Notice tone="warning" title="Mainnet mode">Transactions move real assets. This software has not been independently audited.</Notice>}
      <Card>
        <CardHeader><CardTitle>{prefs.testnetMode ? "Test networks" : "Main networks"}</CardTitle></CardHeader>
        <CardContent className="divide-y">
          {list.map((n, i) => {
            const h = health[i];
            const hidden = prefs.hiddenNetworks.includes(n.id);
            return (
              <div key={n.id} className="flex items-center gap-4 py-3.5">
                <NetworkDot color={n.color} className="size-2.5" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium">{n.name} {n.family === "btc" && <Badge>Bitcoin</Badge>} {n.isLocal && <Badge>Dev</Badge>}</p>
                  <p className="text-xs text-muted-foreground">
                    {n.family === "evm" ? `Chain ID ${n.chainId} · ${n.nativeSymbol}` : `BIP84 native SegWit · ${n.nativeSymbol}`}
                    {n.explorerUrl && <> · <a className="inline-flex items-center gap-0.5 hover:text-foreground" href={n.explorerUrl} target="_blank" rel="noopener noreferrer">Explorer <ExternalLink className="size-3" /></a></>}
                  </p>
                </div>
                <div className="hidden text-right text-xs sm:block">
                  {hidden ? <span className="text-muted-foreground">Hidden</span> : h.isLoading ? <span className="text-muted-foreground">Checking…</span> : h.isError ? <Badge tone="danger">Unreachable</Badge> : (
                    <span className="text-muted-foreground"><Badge tone="success">Online</Badge> {h.data?.height ? `#${h.data.height.toLocaleString()} · ` : ""}{h.data?.ms} ms</span>
                  )}
                </div>
                <Switch
                  checked={!hidden}
                  aria-label={`Show ${n.name}`}
                  onCheckedChange={(on) => prefsStore.set((s) => ({ ...s, hiddenNetworks: on ? s.hiddenNetworks.filter((x) => x !== n.id) : [...s.hiddenNetworks, n.id] }))}
                />
              </div>
            );
          })}
        </CardContent>
      </Card>
      <Notice title="Adding networks">
        Adding custom RPC networks from the interface is not available yet: the app’s Content Security Policy only lets the browser talk to this server, which proxies vetted RPC providers. Additional EVM chains are added by operators with one entry in <code>src/lib/chains/registry.ts</code> (see README).
      </Notice>
    </div>
  );
}
