"use client";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Circle, ExternalLink, Globe, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge, Dialog, DialogContent, EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { NetworkLabel, PageHeader } from "@/components/wallet/common";
import { Gate } from "@/components/wallet/gate";
import { useEntitlements } from "@/hooks/use-entitlements";
import { useHistory } from "@/hooks/use-history";
import { tokensFor } from "@/hooks/use-portfolio";
import { useActiveNetworks, useKeyring, usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { explorerAddressUrl, explorerTxUrl, getNetwork, type EvmNetwork } from "@/lib/chains/registry";
import { publicClientFor } from "@/lib/evm/client";
import { broadcast, prepareCall, signPrepared, type PreparedTx } from "@/lib/evm/send";
import { SECURITY_DATA_CHAINS } from "@/lib/market/platforms";
import { generateAlerts, type ApprovalState, type WalletAlert } from "@/lib/security/alerts";
import { approvalCandidates, readApprovalStates, revokeCall } from "@/lib/security/approval-scan";
import type { SiteFinding } from "@/lib/security/phishing";
import { recordTx } from "@/lib/state/tx-store";
import { formatAmount, friendlyError, shortAddr } from "@/lib/util/format";
import { getEvmSigner } from "@/lib/wallet/keyring";

function Checklist() {
  const k = useKeyring();
  const prefs = usePrefs();
  const unverified = k.wallets.filter((w) => w.kind === "mnemonic" && !w.backedUp);
  const items = [
    { ok: unverified.length === 0, label: "Recovery phrases verified", detail: unverified.length ? `${unverified.length} wallet(s) not verified.` : "All recovery-phrase wallets are verified.", href: "/security" },
    { ok: prefs.autoLockMinutes <= 15, label: "Auto-lock 15 minutes or less", detail: `Currently ${prefs.autoLockMinutes} minutes.`, href: "/security" },
    { ok: prefs.testnetMode, label: "Testnet mode during development", detail: prefs.testnetMode ? "Transactions use test assets." : "Mainnet: transactions move real funds.", href: undefined },
    { ok: true, label: "Keys encrypted on this device", detail: "AES-256-GCM vault; keys never leave the browser.", href: undefined },
  ];
  const score = items.filter((i) => i.ok).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-4" /> Security checklist <Badge tone={score === items.length ? "success" : "warning"}>{score}/{items.length}</Badge></CardTitle>
      </CardHeader>
      <CardContent className="divide-y">
        {items.map((i) => (
          <div key={i.label} className="flex items-start gap-3 py-2.5">
            {i.ok ? <CheckCircle2 className="mt-0.5 size-4 text-success" /> : <Circle className="mt-0.5 size-4 text-warning" />}
            <div className="flex-1">
              <p className="text-sm font-medium">{i.label}</p>
              <p className="text-xs text-muted-foreground">{i.detail}</p>
            </div>
            {!i.ok && i.href && <Button asChild size="sm" variant="outline"><Link href={i.href}>Fix</Link></Button>}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function SiteChecker() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ local: { host: string | null; findings: SiteFinding[]; verdict: string }; provider: { available: boolean; listed?: boolean; reason?: string; source?: string } } | null>(null);
  async function check(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await fetch(`/api/security/site?url=${encodeURIComponent(url)}`);
      const b = await r.json();
      if (!r.ok) throw new Error(b.error ?? "Check failed");
      setRes(b);
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }
  const danger = res && (res.local.verdict === "danger" || res.provider.listed);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Globe className="size-4" /> Check a website</CardTitle>
        <CardDescription>Before connecting your wallet, check a dApp address for phishing signs.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={check} className="flex gap-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://app.example.com" aria-label="Website address" autoComplete="off" spellCheck={false} />
          <Button type="submit" loading={busy} disabled={!url.trim()}>Check</Button>
        </form>
        {res && (
          <div className="space-y-2">
            {res.provider.listed && <Notice tone="danger" title="Reported phishing site">This domain is on {res.provider.source}&apos;s phishing list. Do not connect your wallet.</Notice>}
            {res.local.findings.map((f) => <Notice key={f.title} tone={f.level === "danger" ? "danger" : f.level === "warning" ? "warning" : "info"} title={f.title}>{f.detail}</Notice>)}
            {!danger && res.local.findings.length === 0 && <Notice title={`No warning signs found for ${res.local.host}`}>This does not prove the site is safe. Check the domain letter by letter and use bookmarks.</Notice>}
            <p className="text-xs text-muted-foreground">
              Phishing list: {res.provider.available ? `${res.provider.source} — ${res.provider.listed ? "listed" : "not listed"}` : `unavailable (${res.provider.reason})`}. Local checks: look-alike names, punycode, raw IPs, bait words.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

type Revoke = { a: ApprovalState; prepared?: PreparedTx; error?: string; busy?: boolean } | null;

export default function SecurityCenter() {
  const account = useSelectedAccount();
  const prefs = usePrefs();
  const ent = useEntitlements();
  const networks = useActiveNetworks();
  const evmNets = networks.filter((n): n is EvmNetwork => n.family === "evm");
  const h = useHistory(account, networks);
  const qc = useQueryClient();
  const [revoke, setRevoke] = useState<Revoke>(null);

  const byNet = useMemo(() => {
    const m = new Map<string, ReturnType<typeof approvalCandidates>>();
    for (const n of evmNets) m.set(n.id, approvalCandidates(h.items.filter((t) => t.networkId === n.id)));
    return m;
  }, [h.items, evmNets]);

  const approvalQs = useQueries({
    queries: evmNets.map((n) => {
      const cands = byNet.get(n.id) ?? [];
      return {
        queryKey: ["approvals", n.id, account?.evmAddress, cands.map((c) => `${c.token}:${c.spender}`).join(",")],
        enabled: Boolean(account) && cands.length > 0,
        staleTime: 60_000,
        retry: 1,
        queryFn: async () => {
          const states = await readApprovalStates(publicClientFor(n), n, account!.evmAddress, cands, tokensFor(n, prefs.customTokens));
          if (!SECURITY_DATA_CHAINS.has(n.chainId)) return states;
          return Promise.all(
            states.map(async (s) => {
              const r = await fetch(`/api/security/address?chainId=${n.chainId}&address=${s.spender}`).then((x) => x.json()).catch(() => null);
              return r?.available && r.flagged ? { ...s, spenderFlags: r.labels as string[] } : s;
            }),
          );
        },
      };
    }),
  });
  const approvals = approvalQs.flatMap((q) => q.data ?? []);
  const active = approvals.filter((a) => (a.kind === "erc20" ? (a.allowance ?? 0n) > 0n : a.approvedForAll));
  const approvalsLoading = approvalQs.some((q) => q.isLoading && q.fetchStatus !== "idle");
  const approvalErrors = approvalQs.filter((q) => q.error).length;

  const known = useMemo(() => new Set(evmNets.flatMap((n) => tokensFor(n, prefs.customTokens).map((t) => t.address.toLowerCase()))), [evmNets, prefs.customTokens]);
  const alerts = account ? generateAlerts({ items: h.items, owners: [account.evmAddress, account.btc?.mainnet ?? "", account.btc?.testnet ?? ""].filter(Boolean), knownTokens: known, approvals }) : [];
  const advancedOk = ent.can("alerts.advanced");
  const visible = alerts.filter((a) => !a.advanced || advancedOk);
  const hiddenAdvanced = alerts.length - visible.length;

  async function openRevoke(a: ApprovalState) {
    setRevoke({ a, busy: true });
    try {
      const n = getNetwork(a.networkId) as EvmNetwork;
      const call = revokeCall(a);
      const prepared = await prepareCall(publicClientFor(n), { from: account!.evmAddress, ...call });
      setRevoke({ a, prepared });
    } catch (e) {
      setRevoke({ a, error: friendlyError(e) });
    }
  }

  async function confirmRevoke() {
    if (!revoke?.prepared) return;
    const { a, prepared } = revoke;
    setRevoke({ ...revoke, busy: true });
    try {
      const n = getNetwork(a.networkId) as EvmNetwork;
      const client = publicClientFor(n);
      const signer = await getEvmSigner(account!.id);
      const hash = await broadcast(client, await signPrepared(signer, prepared));
      recordTx({ id: `${n.id}:${hash}`, networkId: n.id, hash, from: account!.evmAddress, to: a.token, direction: "out", type: "approve", kind: "approve", value: "0", symbol: a.tokenSymbol, decimals: 0, status: "pending", local: true, account: account!.evmAddress.toLowerCase(), approval: { kind: a.kind, token: a.token, spender: a.spender, amount: "0", approved: false } });
      toast.success("Revoke submitted", { description: "The permission is removed once the transaction confirms." });
      setRevoke(null);
      client.waitForTransactionReceipt({ hash, timeout: 180_000 }).then(() => qc.invalidateQueries({ queryKey: ["approvals", n.id] })).catch(() => undefined);
    } catch (e) {
      setRevoke({ a, prepared, error: friendlyError(e) });
    }
  }

  const tone = (l: WalletAlert["level"]) => (l === "danger" ? "danger" : l === "warning" ? "warning" : "info");
  return (
    <div className="space-y-6">
      <PageHeader title="Security center" description="Token permissions, suspicious activity and phishing checks for the selected account." />
      <Notice>Automated checks are a safety net, not a guarantee. They only see what is in your recent on-chain history and in third-party data.</Notice>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldAlert className="size-4" /> Alerts {visible.length > 0 && <Badge tone={visible.some((a) => a.level === "danger") ? "danger" : "warning"}>{visible.length}</Badge>}</CardTitle>
          <CardDescription>From your recent transactions on active networks and current approval state.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {h.isLoading ? <Skeleton className="h-16" /> : visible.length === 0 ? <p className="text-sm text-muted-foreground">No alerts in the history we can see.</p> : visible.slice(0, 30).map((a) => {
            const n = a.networkId ? getNetwork(a.networkId) : undefined;
            const url = n && a.hash ? explorerTxUrl(n, a.hash) : null;
            return (
              <Notice key={a.id} tone={tone(a.level)} title={a.title}>
                {a.detail}
                {(n || url) && <span className="mt-1 flex items-center gap-2">{n && <NetworkLabel network={n} />}{url && <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1">View <ExternalLink className="size-3" /></a>}</span>}
              </Notice>
            );
          })}
          {hiddenAdvanced > 0 && <Gate feature="alerts.advanced" title={`${hiddenAdvanced} advanced alert${hiddenAdvanced > 1 ? "s" : ""} (address poisoning, unusual transfers)`} compact>{null}</Gate>}
          {hiddenAdvanced === 0 && !advancedOk && <Gate feature="alerts.advanced" title="Address-poisoning and unusual-transfer detection" compact>{null}</Gate>}
          {h.unavailable.length > 0 && <p className="text-xs text-muted-foreground">History unavailable on: {h.unavailable.map((u) => u.network.shortName).join(", ")}.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Token approvals</CardTitle>
          <CardDescription>Contracts you allowed to spend your tokens. Revoke the ones you no longer use.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1">
          {h.isLoading || approvalsLoading ? <Skeleton className="h-16" /> : active.length === 0 ? (
            <EmptyState icon={<ShieldCheck className="size-5" />} title="No active approvals found">Based on the approvals in your recent history on active networks.</EmptyState>
          ) : (
            active.map((a) => {
              const n = getNetwork(a.networkId)!;
              const spenderUrl = explorerAddressUrl(n, a.spender);
              return (
                <div key={`${a.networkId}:${a.token}:${a.spender}`} className="flex flex-wrap items-center gap-3 rounded-lg px-2 py-3 hover:bg-muted/50">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {a.tokenSymbol}
                      {a.kind === "all" ? <Badge tone="warning">All NFTs</Badge> : a.unlimited ? <Badge tone="danger">Unlimited</Badge> : <Badge>{a.decimals != null ? `${formatAmount(a.allowance ?? 0n, a.decimals)} ${a.tokenSymbol}` : `${(a.allowance ?? 0n).toString()} base units`}</Badge>}
                      {!a.spenderIsContract && <Badge tone="danger">Personal address</Badge>}
                      {a.spenderFlags?.length ? <Badge tone="danger"><AlertTriangle className="size-3" /> Flagged</Badge> : null}
                    </p>
                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <NetworkLabel network={n} /> · spender{" "}
                      {spenderUrl ? <a href={spenderUrl} target="_blank" rel="noopener noreferrer" className="font-mono hover:text-foreground">{shortAddr(a.spender, 6)}</a> : <span className="font-mono">{shortAddr(a.spender, 6)}</span>}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => openRevoke(a)}>Revoke</Button>
                </div>
              );
            })
          )}
          {approvalErrors > 0 && <p className="text-xs text-warning">Could not read approvals on {approvalErrors} network(s).</p>}
          <p className="pt-2 text-xs text-muted-foreground">Coverage: approvals made in the last 50 transactions per network. Older approvals may not appear here.</p>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <SiteChecker />
        <Checklist />
      </div>

      <Dialog open={Boolean(revoke)} onOpenChange={(o) => !o && setRevoke(null)}>
        {revoke && (
          <DialogContent title={`Revoke ${revoke.a.tokenSymbol} permission`} description="This sends an on-chain transaction that sets the permission to zero. You pay a network fee.">
            {(() => {
              const n = getNetwork(revoke.a.networkId) as EvmNetwork;
              return (
                <div className="space-y-3 text-sm">
                  <Row k="Network" v={n.name} />
                  <Row k="Token contract" v={<span className="font-mono text-xs">{shortAddr(revoke.a.token, 6)}</span>} />
                  <Row k="Spender" v={<span className="font-mono text-xs">{shortAddr(revoke.a.spender, 6)}</span>} />
                  <Row k="Action" v={revoke.a.kind === "erc20" ? "approve(spender, 0)" : "setApprovalForAll(operator, false)"} />
                  {revoke.prepared && <Row k="Max network fee" v={`${formatAmount(revoke.prepared.maxFee, 18, 6)} ${n.nativeSymbol}`} />}
                  {revoke.error && <Notice tone="danger">{revoke.error}</Notice>}
                  <Button className="w-full" onClick={confirmRevoke} loading={revoke.busy} disabled={!revoke.prepared}>Confirm and sign</Button>
                </div>
              );
            })()}
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}
