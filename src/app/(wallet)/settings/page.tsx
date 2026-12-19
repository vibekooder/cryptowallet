"use client";
import { BRAND } from "@/lib/brand";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Cloud, CloudOff } from "lucide-react";
import { useTheme } from "next-themes";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { Badge, Notice, Switch } from "@/components/ui/misc";
import { PageHeader } from "@/components/wallet/common";
import { useKeyring, usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { signIn, syncWallets } from "@/lib/account-sync";
import { api } from "@/lib/api-client";
import { prefsStore } from "@/lib/state/prefs";
import { shortAddr } from "@/lib/util/format";

interface Config {
  accounts: boolean;
  swaps: boolean;
  historyProvider: string;
  premiumRpc: boolean;
  marketDataKey: boolean;
  walletConnect: boolean;
}

export default function Settings() {
  const prefs = usePrefs();
  const k = useKeyring();
  const account = useSelectedAccount();
  const { theme, setTheme } = useTheme();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const config = useQuery({ queryKey: ["config"], queryFn: () => api<Config>("/api/config") });
  const session = useQuery({ queryKey: ["session"], queryFn: () => api<{ configured: boolean; user: { address: string; sessionExpires: string } | null }>("/api/auth/session") });
  const security = useQuery({
    queryKey: ["security-events"],
    queryFn: () => api<{ events: { id: string; type: string; createdAt: string; userAgent: string | null }[]; sessions: { id: string; createdAt: string; userAgent: string | null; current: boolean }[] }>("/api/me/security"),
    enabled: Boolean(session.data?.user),
  });

  async function doSignIn() {
    if (!account) return;
    setBusy(true);
    try {
      await signIn(account);
      await syncWallets(k);
      await api("/api/me/preferences", { method: "PUT", body: { fiatCurrency: prefs.fiat, theme: (theme as "light" | "dark" | "system") ?? "system", testnetMode: prefs.testnetMode, hiddenNetworks: prefs.hiddenNetworks, autoLockMinutes: prefs.autoLockMinutes } });
      toast.success("Signed in. Public wallet metadata synced.");
      qc.invalidateQueries({ queryKey: ["session"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" />
      <Card>
        <CardHeader><CardTitle>Preferences</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          <Row title="Display currency" desc="Used for estimated portfolio values.">
            <NativeSelect className="w-32" value={prefs.fiat} onChange={(e) => prefsStore.set({ fiat: e.target.value as "USD" | "EUR" })} aria-label="Currency">
              <option value="USD">USD $</option>
              <option value="EUR">EUR €</option>
            </NativeSelect>
          </Row>
          <Row title="Appearance">
            <NativeSelect className="w-32" value={theme ?? "system"} onChange={(e) => setTheme(e.target.value)} aria-label="Theme">
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </NativeSelect>
          </Row>
          <Row title="Hide balances" desc="Mask amounts when others can see your screen.">
            <Switch checked={prefs.hideBalances} onCheckedChange={(v) => prefsStore.set({ hideBalances: v })} aria-label="Hide balances" />
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Account & sync</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Optional. Sign in with your wallet (Sign-In with Ethereum) to store public addresses, labels and preferences on the server. Recovery phrases, private keys and passwords are never uploaded.</p>
          {session.data && !session.data.configured ? (
            <Notice tone="info">Account sync is not configured on this server (no database). The wallet works fully without it.</Notice>
          ) : session.data?.user ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Cloud className="size-4 text-success" />
                <span className="flex-1 text-sm">Signed in as <span className="font-mono">{shortAddr(session.data.user.address, 6)}</span></span>
                <Button size="sm" variant="outline" loading={busy} onClick={async () => { setBusy(true); try { await syncWallets(k); toast.success("Synced"); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>Sync now</Button>
                <Button size="sm" variant="ghost" onClick={async () => { await api("/api/auth/logout", { method: "POST", body: {} }); qc.invalidateQueries({ queryKey: ["session"] }); }}>Sign out</Button>
              </div>
              {security.data && (
                <div className="space-y-3 border-t pt-4 text-sm">
                  <p className="font-medium">Active sessions</p>
                  {security.data.sessions.map((s) => (
                    <div key={s.id} className="flex items-center gap-3">
                      <span className="flex-1 truncate text-muted-foreground">{s.userAgent ?? "Unknown device"} · {new Date(s.createdAt).toLocaleString()}</span>
                      {s.current ? <Badge tone="accent">This device</Badge> : <Button size="sm" variant="ghost" onClick={async () => { await api(`/api/me/sessions/${s.id}`, { method: "DELETE", body: {} }); security.refetch(); }}>Revoke</Button>}
                    </div>
                  ))}
                  <p className="pt-2 font-medium">Recent security events</p>
                  <ul className="space-y-1 text-muted-foreground">
                    {security.data.events.slice(0, 8).map((e) => <li key={e.id}>{e.type.replace(/_/g, " ")} · {new Date(e.createdAt).toLocaleString()}</li>)}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <CloudOff className="size-4 text-muted-foreground" />
              <span className="flex-1 text-sm text-muted-foreground">Not signed in</span>
              <Button size="sm" onClick={doSignIn} loading={busy} disabled={!account}>Sign in with {account?.label}</Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Server integrations</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {config.data ? (
            <>
              <Status ok label="Balances & sending (RPC proxy)" note={config.data.premiumRpc ? "Alchemy + public fallback" : "Public RPC endpoints (set ALCHEMY_API_KEY for reliability)"} />
              <Status ok label="Transaction history" note={config.data.historyProvider === "etherscan" ? "Etherscan V2" : "Blockscout (no key); BNB Chain and Polygon Amoy need ETHERSCAN_API_KEY"} />
              <Status ok label="Market prices" note={config.data.marketDataKey ? "CoinGecko (API key)" : "CoinGecko public API, rate limited"} />
              <Status ok={config.data.swaps} label="DEX swaps" note={config.data.swaps ? "0x Swap API" : "Set ZEROX_API_KEY"} />
              <Status ok={config.data.walletConnect} label="WalletConnect" note={config.data.walletConnect ? "Reown project configured" : "Set NEXT_PUBLIC_REOWN_PROJECT_ID"} />
              <Status ok={config.data.accounts} label="Account sync" note={config.data.accounts ? "PostgreSQL" : "Set DATABASE_URL"} />
            </>
          ) : (
            <p className="text-muted-foreground">Loading…</p>
          )}
        </CardContent>
      </Card>
      <p className="text-center text-xs text-muted-foreground">{BRAND.name} 0.1 · Not independently audited · Use testnets or small amounts</p>
    </div>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div><p className="font-medium">{title}</p>{desc && <p className="text-sm text-muted-foreground">{desc}</p>}</div>
      {children}
    </div>
  );
}

function Status({ ok, label, note }: { ok: boolean; label: string; note: string }) {
  return (
    <div className="flex items-center gap-3">
      <Badge tone={ok ? "success" : "neutral"}>{ok ? "On" : "Off"}</Badge>
      <span className="font-medium">{label}</span>
      <span className="ml-auto text-right text-xs text-muted-foreground">{note}</span>
    </div>
  );
}
