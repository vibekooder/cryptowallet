"use client";
import { Download } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";
import { AreaChart } from "@/components/wallet/area-chart";
import { Change, Money } from "@/components/wallet/common";
import { useHistory } from "@/hooks/use-history";
import { useValuedPortfolio, type ValuedHolding } from "@/hooks/use-portfolio";
import { usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { computeInsights, unusualBalanceChanges } from "@/lib/analytics/insights";
import { getNetwork } from "@/lib/chains/registry";
import { recordSnapshot, snapshotKey, snapshotStore } from "@/lib/state/snapshots";
import { formatAmount } from "@/lib/util/format";

/** Records a local portfolio snapshot (at most hourly) while the wallet is open. */
export function SnapshotRecorder() {
  const account = useSelectedAccount();
  const prefs = usePrefs();
  const p = useValuedPortfolio(account);
  const ready = Boolean(account && p.prices.data && !p.isLoading && p.errors.length === 0 && p.valued.length > 0);
  useEffect(() => {
    if (!ready || !account) return;
    const amounts: Record<string, number> = {};
    const symbols: Record<string, string> = {};
    for (const h of p.valued) {
      amounts[h.id] = h.amount;
      symbols[h.id] = h.symbol;
    }
    recordSnapshot(snapshotKey(account.id, prefs.testnetMode), { t: Date.now(), total: p.total, currency: prefs.fiat, amounts, symbols });
  }, [ready, account, p.total, p.valued, prefs.testnetMode, prefs.fiat]);
  return null;
}

export function useSnapshots() {
  const account = useSelectedAccount();
  const prefs = usePrefs();
  const all = useSyncExternalStore(snapshotStore.subscribe, snapshotStore.get, snapshotStore.serverSnapshot);
  if (!account) return [];
  return (all.series[snapshotKey(account.id, prefs.testnetMode)] ?? []).filter((s) => s.currency === prefs.fiat);
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export function InsightsCard({ valued, reference }: { valued: ValuedHolding[]; reference: boolean }) {
  const ins = computeInsights(valued.map((v) => ({ id: v.id, symbol: v.symbol, coingeckoId: v.coingeckoId, networkName: v.network.shortName, amount: v.amount, value: v.value, change24h: v.change24h })));
  return (
    <Card>
      <CardHeader><CardTitle>Portfolio insights</CardTitle><CardDescription>From current balances and live market data.</CardDescription></CardHeader>
      <CardContent className="space-y-5">
        {ins.total === 0 ? <p className="text-sm text-muted-foreground">No priced balances yet.</p> : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Tile k="Largest asset share" v={ins.concentration.top ? pct(ins.concentration.top.share) : "—"} />
              <Tile k="Effective # of assets" v={ins.concentration.diversification.toFixed(1)} hint="1 / Herfindahl index" />
              <Tile k="Stablecoins" v={pct(ins.stablecoin.share)} />
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Network distribution</p>
              <ul className="space-y-1.5 text-sm">
                {ins.networks.map((n) => (
                  <li key={n.name} className="flex items-center gap-2">
                    <span className="w-24 truncate">{n.name}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full bg-accent" style={{ width: pct(n.share) }} /></span>
                    <span className="w-12 text-right text-xs tabular text-muted-foreground">{pct(n.share)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <MiniList title="Largest holdings" rows={ins.largest.map((h) => ({ k: `${h.symbol} · ${h.networkName}`, v: <Money value={h.value} reference={reference} /> }))} />
              <MiniList title="Biggest 24h gainers" rows={ins.gainers.map((h) => ({ k: h.symbol, v: <Change value={h.change24h} /> }))} empty="No gainers today" />
              <MiniList title="Biggest 24h losers" rows={ins.losers.map((h) => ({ k: h.symbol, v: <Change value={h.change24h} /> }))} empty="No losers today" />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function RiskCard({ valued }: { valued: ValuedHolding[] }) {
  const snaps = useSnapshots();
  const ins = computeInsights(valued.map((v) => ({ id: v.id, symbol: v.symbol, coingeckoId: v.coingeckoId, networkName: v.network.shortName, amount: v.amount, value: v.value, change24h: v.change24h })));
  const changes = unusualBalanceChanges(snaps).slice(0, 8);
  return (
    <Card>
      <CardHeader><CardTitle>Risk monitoring</CardTitle><CardDescription>Indicators to review, not advice.</CardDescription></CardHeader>
      <CardContent className="space-y-2">
        {ins.risks.length === 0 ? <p className="text-sm text-muted-foreground">No risk indicators right now.</p> : ins.risks.map((r) => <Notice key={r.title} tone={r.level === "danger" ? "danger" : r.level === "warning" ? "warning" : "info"} title={r.title}>{r.detail}</Notice>)}
        <p className="pt-2 text-xs font-medium text-muted-foreground">Unusual balance changes (≥25% between recorded snapshots)</p>
        {snaps.length < 2 ? <p className="text-sm text-muted-foreground">Needs at least two snapshots. Owlet records one per hour while the wallet is open.</p> : changes.length === 0 ? <p className="text-sm text-muted-foreground">None detected.</p> : (
          <ul className="space-y-1 text-sm">
            {changes.map((c) => (
              <li key={`${c.assetId}:${c.t}`} className="flex justify-between gap-2">
                <span>{c.symbol} <span className="text-xs text-muted-foreground">({getNetwork(c.assetId.split("/")[0])?.shortName ?? ""})</span></span>
                <span className="tabular text-xs">{c.from.toPrecision(4)} → {c.to.toPrecision(4)} · {new Date(c.t).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function RecordedHistoryCard({ reference }: { reference: boolean }) {
  const snaps = useSnapshots();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recorded portfolio value</CardTitle>
        <CardDescription>{snaps.length ? `Real snapshots of your balances on this device since ${new Date(snaps[0].t).toLocaleDateString()}. Nothing before that is estimated or back-filled.` : "Tracking starts now: Owlet records your portfolio value hourly while the wallet is open on this device."}</CardDescription>
      </CardHeader>
      <CardContent>
        {snaps.length > 1 ? <AreaChart points={snaps.map((s) => [s.t, s.total] as [number, number])} height={140} /> : <p className="text-sm text-muted-foreground">{snaps.length === 1 ? "1 snapshot recorded so far." : "No snapshots yet."}</p>}
        {reference && <p className="mt-2 text-xs text-muted-foreground">Testnet mode: values are reference only.</p>}
      </CardContent>
    </Card>
  );
}

function csv(rows: (string | number)[][]) {
  return rows.map((r) => r.map((c) => {
    const s = String(c);
    // Neutralise spreadsheet formula injection and quote.
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  }).join(",")).join("\n");
}

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ReportsCard({ valued }: { valued: ValuedHolding[] }) {
  const account = useSelectedAccount();
  const prefs = usePrefs();
  const h = useHistory(account, valued.length ? [...new Map(valued.map((v) => [v.network.id, v.network])).values()] : []);
  const stamp = new Date().toISOString().slice(0, 10);
  return (
    <Card>
      <CardHeader><CardTitle>Reports</CardTitle><CardDescription>CSV exports generated on this device. Values are estimates at the time of export.</CardDescription></CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => download(`owlet-holdings-${stamp}.csv`, csv([["network", "asset", "amount", `price_${prefs.fiat}`, `value_${prefs.fiat}`, "change_24h_pct", "testnet"], ...valued.map((v) => [v.network.name, v.symbol, v.amount, v.price ?? "", v.value ?? "", v.change24h ?? "", v.network.isTestnet ? "yes" : "no"])]))}>
          <Download /> Holdings CSV
        </Button>
        <Button variant="outline" size="sm" disabled={!h.items.length} onClick={() => download(`owlet-activity-${stamp}.csv`, csv([["time_utc", "network", "type", "direction", "status", "amount", "asset", "from", "to", "hash"], ...h.items.map((t) => [t.timestamp ? new Date(t.timestamp).toISOString() : "pending", getNetwork(t.networkId)?.name ?? t.networkId, t.type, t.direction, t.status, formatAmount(BigInt(t.value || "0"), t.decimals, 18), t.symbol, t.from, t.to, t.hash])]))}>
          <Download /> Activity CSV
        </Button>
      </CardContent>
    </Card>
  );
}

function Tile({ k, v, hint }: { k: string; v: string; hint?: string }) {
  return (
    <div className="rounded-lg bg-muted px-3 py-2.5" title={hint}>
      <p className="text-[11px] text-muted-foreground">{k}</p>
      <p className="tabular text-sm font-medium">{v}</p>
    </div>
  );
}

function MiniList({ title, rows, empty }: { title: string; rows: { k: string; v: React.ReactNode }[]; empty?: string }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">{title}</p>
      {rows.length ? <ul className="space-y-1 text-sm">{rows.map((r) => <li key={r.k} className="flex justify-between gap-2"><span className="truncate">{r.k}</span>{r.v}</li>)}</ul> : <p className="text-sm text-muted-foreground">{empty ?? "—"}</p>}
    </div>
  );
}

