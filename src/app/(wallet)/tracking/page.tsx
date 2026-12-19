"use client";
import { Eye, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Badge, Dialog, DialogContent, DialogTrigger, EmptyState, Notice } from "@/components/ui/misc";
import { Money, PageHeader } from "@/components/wallet/common";
import { Gate } from "@/components/wallet/gate";
import { useTracked } from "@/components/wallet/tracked";
import { useEntitlements } from "@/hooks/use-entitlements";
import { useValuedPortfolio } from "@/hooks/use-portfolio";
import { useKeyring, usePrefs } from "@/hooks/use-stores";
import { parseTrackableAddress, trackedOwner, trackedStore, type TrackedWallet } from "@/lib/state/tracked";
import { shortAddr } from "@/lib/util/format";

function AddTracked({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [addr, setAddr] = useState("");
  const [label, setLabel] = useState("");
  const k = useKeyring();
  const parsed = addr.trim() ? parseTrackableAddress(addr) : null;
  const existing = useTracked();
  const own = parsed?.ok && k.accounts.some((a) => a.evmAddress.toLowerCase() === parsed.address.toLowerCase() || a.btc?.mainnet === parsed.address || a.btc?.testnet === parsed.address);
  const dup = parsed?.ok && existing.some((w) => w.address.toLowerCase() === parsed.address.toLowerCase());
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!parsed?.ok || dup) return;
    const w: TrackedWallet = { id: crypto.randomUUID(), label: label.trim().slice(0, 40) || shortAddr(parsed.address), family: parsed.family, address: parsed.address, btcNetwork: parsed.family === "btc" ? parsed.btcNetwork : undefined, addedAt: Date.now() };
    trackedStore.set((s) => ({ wallets: [...s.wallets, w] }));
    toast.success("Wallet added to tracking");
    setOpen(false);
    setAddr("");
    setLabel("");
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={disabled}><Plus /> Track a wallet</Button>
      </DialogTrigger>
      <DialogContent title="Track a public wallet" description="Watch-only. Paste a public address — never a recovery phrase or private key.">
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="t-addr">Address (EVM 0x… or Bitcoin)</Label>
            <Input id="t-addr" value={addr} onChange={(e) => setAddr(e.target.value)} autoComplete="off" spellCheck={false} className="font-mono text-sm" aria-invalid={parsed ? !parsed.ok : undefined} />
            {parsed && !parsed.ok && <p className="text-xs text-danger">{parsed.error}</p>}
            {parsed?.ok && <p className="text-xs text-muted-foreground">{parsed.family === "evm" ? "EVM address — tracked on all active EVM networks." : `Bitcoin ${parsed.btcNetwork} address.`}</p>}
            {dup && <p className="text-xs text-warning">You already track this address.</p>}
            {own && <p className="text-xs text-muted-foreground">This is one of your own accounts.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="t-label">Label (optional)</Label>
            <Input id="t-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="e.g. Treasury, Friend" />
          </div>
          <Button type="submit" className="w-full" disabled={!parsed?.ok || Boolean(dup)}>Start tracking</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TrackedCard({ w, onTotal }: { w: TrackedWallet; onTotal: (id: string, v: number | undefined) => void }) {
  const p = useValuedPortfolio(trackedOwner(w));
  const priced = p.prices.data ? p.total : undefined;
  useEffect(() => onTotal(w.id, priced), [w.id, priced, onTotal]);
  const nonZero = p.valued.filter((x) => x.raw > 0n).length;
  return (
    <Card className="transition-colors hover:bg-muted/40">
      <Link href={`/tracking/${w.id}`} className="block p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-9 place-items-center rounded-full bg-muted"><Eye className="size-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{w.label}</p>
            <p className="font-mono text-xs text-muted-foreground">{shortAddr(w.address, 6)}</p>
          </div>
          <Badge>{w.family === "evm" ? "EVM" : `BTC ${w.btcNetwork}`}</Badge>
        </div>
        <div className="mt-4 flex items-end justify-between">
          <div>
            <Money value={priced} reference={p.isReference} className="text-xl font-semibold" />
            <p className="text-xs text-muted-foreground">{p.isLoading ? "Loading balances…" : `${nonZero} asset${nonZero === 1 ? "" : "s"} with a balance`}</p>
          </div>
          {p.errors.length > 0 && <span className="text-xs text-warning">{p.errors.length} network{p.errors.length > 1 ? "s" : ""} unavailable</span>}
        </div>
      </Link>
    </Card>
  );
}

export default function Tracking() {
  const wallets = useTracked();
  const e = useEntitlements();
  const prefs = usePrefs();
  const [totals, setTotals] = useState<Record<string, number | undefined>>({});
  const onTotal = useState(() => (id: string, v: number | undefined) => setTotals((t) => (t[id] === v ? t : { ...t, [id]: v })))[0];
  const atLimit = e.limits.trackedWallets != null && wallets.length >= e.limits.trackedWallets;
  const combined = wallets.reduce((s, w) => s + (totals[w.id] ?? 0), 0);
  return (
    <div className="space-y-5">
      <PageHeader title="Wallet tracking" description="Follow any public address. Watch-only: no keys, no signing." actions={<AddTracked disabled={atLimit} />} />
      {atLimit && <Notice title={`Free plan tracks up to ${e.limits.trackedWallets} wallets`}>Remove one, or <Link href="/premium">upgrade to Pro</Link> for unlimited tracking.</Notice>}
      {prefs.testnetMode && wallets.length > 0 && <Notice>Showing balances on test networks. Switch to mainnet in the header to see mainnet balances of these addresses.</Notice>}
      {wallets.length === 0 ? (
        <Card><EmptyState icon={<Eye className="size-5" />} title="No tracked wallets yet">Add a public address to follow its balances and transactions. Tracking never needs a private key.</EmptyState></Card>
      ) : (
        <>
          <Gate feature="dashboards.multiple" title="Combined dashboard across tracked wallets" compact>
            <Card>
              <CardHeader><CardTitle>Combined value of tracked wallets</CardTitle></CardHeader>
              <CardContent><Money value={combined} reference={prefs.testnetMode} className="text-3xl font-semibold" /><p className="mt-1 text-xs text-muted-foreground">Sum of priced assets across {wallets.length} tracked wallet{wallets.length > 1 ? "s" : ""} on active networks.</p></CardContent>
            </Card>
          </Gate>
          <div className="grid gap-4 sm:grid-cols-2">
            {wallets.map((w) => (
              <div key={w.id} className="relative">
                <TrackedCard w={w} onTotal={onTotal} />
                <button
                  className="absolute bottom-4 right-4 rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-danger"
                  aria-label={`Stop tracking ${w.label}`}
                  onClick={() => {
                    trackedStore.set((s) => ({ wallets: s.wallets.filter((x) => x.id !== w.id) }));
                    toast("Stopped tracking", { description: w.label });
                  }}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
