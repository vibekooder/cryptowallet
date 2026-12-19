"use client";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { formatUnits } from "viem";
import { AssetIcon } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Notice } from "@/components/ui/misc";
import { Money, NetworkSelect, PageHeader } from "@/components/wallet/common";
import { addressFor, btcClient, useValuedPortfolio, type ValuedHolding } from "@/hooks/use-portfolio";
import { useActiveNetworks, useSelectedAccount } from "@/hooks/use-stores";
import { checkBtcAddress } from "@/lib/btc/address";
import { buildBtcTransfer, signBtc, type BtcBuilt } from "@/lib/btc/send";
import { explorerTxUrl, parseAssetId, type BtcNetwork, type EvmNetwork, type Network } from "@/lib/chains/registry";
import { publicClientFor } from "@/lib/evm/client";
import { broadcast, maxNativeSendable, prepareTransfer, signPrepared, WalletTxError, type FeeSpeed, type PreparedTx } from "@/lib/evm/send";
import { checkEvmAddress } from "@/lib/evm/validation";
import { recordTx } from "@/lib/state/tx-store";
import { formatAmount, parseAmount, shortAddr } from "@/lib/util/format";
import { getBtcKey, getEvmSigner } from "@/lib/wallet/keyring";

type Review = { key: string } & (
  | { family: "evm"; prepared: PreparedTx; to: `0x${string}`; amount: bigint; holding: ValuedHolding; warnings: string[] }
  | { family: "btc"; built: BtcBuilt; to: string; holding: ValuedHolding; feeRate: number }
);

function SendInner() {
  const account = useSelectedAccount();
  const networks = useActiveNetworks();
  const params = useSearchParams();
  const initialAsset = params.get("asset");
  const p = useValuedPortfolio(account);
  const [netId, setNetId] = useState(() => (initialAsset ? parseAssetId(initialAsset).networkId : networks[0]?.id ?? ""));
  const network = networks.find((n) => n.id === netId) ?? networks[0];
  const assets = p.valued.filter((h) => h.network.id === network?.id);
  const [assetSel, setAssetSel] = useState<string>(initialAsset ?? "");
  const holding = assets.find((a) => a.id === assetSel) ?? assets[0];
  const [to, setTo] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [speed, setSpeed] = useState<FeeSpeed>("normal");
  const [btcTarget, setBtcTarget] = useState<"1" | "6" | "144">("6");
  const [reviewState, setReview] = useState<Review | null>(null);
  const [errorState, setErrorState] = useState<{ key: string; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ hash: string; network: Network } | null>(null);
  // A review is only valid for the exact inputs it was prepared with.
  const formKey = JSON.stringify([netId, assetSel, to, amountStr, speed, btcTarget]);
  const review = reviewState?.key === formKey ? reviewState : null;

  const from = account && network ? addressFor(account, network) : null;
  const addrCheck = useMemo(() => {
    if (!network || !to.trim()) return null;
    return network.family === "evm" ? checkEvmAddress(to, { self: from ?? undefined }) : checkBtcAddress(to, (network as BtcNetwork).btcNetwork);
  }, [to, network, from]);
  const amount = holding ? parseAmount(amountStr, holding.decimals) : null;
  const amountErr = amountStr && amount === null ? `Invalid amount (max ${holding?.decimals} decimals)` : amount !== null && holding && amount > holding.raw ? `Exceeds your balance of ${formatAmount(holding.raw, holding.decimals)} ${holding.symbol}` : null;

  const btcFees = useQuery({
    queryKey: ["btc-fees", network?.id],
    queryFn: () => btcClient((network as BtcNetwork).btcNetwork).feeEstimates(),
    enabled: network?.family === "btc",
    staleTime: 60_000,
  });

  // Warn when sending to a contract (tokens sent to contracts are often unrecoverable).
  const recipient = addrCheck?.ok && network?.family === "evm" ? (addrCheck.address as `0x${string}`) : null;
  const codeQuery = useQuery({
    queryKey: ["code", network?.id, recipient],
    queryFn: () => publicClientFor(network as EvmNetwork).getCode({ address: recipient! }),
    enabled: Boolean(recipient),
    staleTime: 60_000,
  });
  const isTokenContract = recipient && network?.family === "evm" && (network as EvmNetwork).tokens.some((t) => t.address.toLowerCase() === recipient.toLowerCase());
  const contractWarning = isTokenContract
    ? "This is a token contract address. Tokens sent to a token contract are usually lost forever."
    : codeQuery.data && codeQuery.data !== "0x"
      ? "The recipient is a smart contract. Make sure it can receive this asset (e.g. an exchange deposit or smart wallet)."
      : null;
  const error = errorState?.key === formKey ? errorState.msg : null;
  const setError = (msg: string | null) => setErrorState(msg ? { key: formKey, msg } : null);

  if (!account || !network) return null;

  async function setMax() {
    if (!holding || !network) return;
    if (!holding.isNative || network.family === "btc") {
      setAmountStr(formatUnits(holding.raw, holding.decimals));
      return;
    }
    try {
      const dest = addrCheck?.ok ? (addrCheck.address as `0x${string}`) : account!.evmAddress;
      const max = await maxNativeSendable(publicClientFor(network as EvmNetwork), account!.evmAddress, dest, speed);
      setAmountStr(formatUnits(max, holding.decimals));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not compute maximum");
    }
  }

  async function onReview(e: React.FormEvent) {
    e.preventDefault();
    if (!holding || !addrCheck?.ok || amount === null || amount === 0n) return;
    setBusy(true);
    setError(null);
    try {
      if (network.family === "evm") {
        const n = network as EvmNetwork;
        const prepared = await prepareTransfer(
          publicClientFor(n),
          {
            from: account!.evmAddress,
            to: addrCheck.address as `0x${string}`,
            amount,
            token: holding.tokenAddress ? { address: holding.tokenAddress, decimals: holding.decimals, symbol: holding.symbol } : undefined,
          },
          speed,
          n.nativeSymbol,
        );
        const warnings = [addrCheck.warning, contractWarning].filter(Boolean) as string[];
        setReview({ key: formKey, family: "evm", prepared, to: addrCheck.address as `0x${string}`, amount, holding, warnings });
      } else {
        const n = network as BtcNetwork;
        const estimate = btcFees.data?.[btcTarget] ?? btcFees.data?.["6"];
        const feeRate = estimate ? Math.max(1, estimate) : undefined;
        if (!feeRate) throw new Error("Fee estimates are unavailable. Try again shortly.");
        const key = await getBtcKey(account!.id, n.btcNetwork);
        const utxos = await btcClient(n.btcNetwork).utxos(key.address);
        const sendMax = amount === holding.raw;
        const built = buildBtcTransfer({ network: n.btcNetwork, from: { address: key.address, publicKey: key.publicKey }, to: addrCheck.address, amount, feeRate, utxos, sendMax });
        key.privateKey.fill(0);
        setReview({ key: formKey, family: "btc", built, to: addrCheck.address, holding, feeRate });
      }
    } catch (err) {
      setError(err instanceof WalletTxError || err instanceof Error ? err.message : "Could not prepare the transaction");
    } finally {
      setBusy(false);
    }
  }

  async function onConfirm() {
    if (!review) return;
    setBusy(true);
    setError(null);
    try {
      if (review.family === "evm") {
        const n = network as EvmNetwork;
        const signer = await getEvmSigner(account!.id);
        const signed = await signPrepared(signer, review.prepared);
        const hash = await broadcast(publicClientFor(n), signed);
        recordTx({
          id: `${n.id}:${hash}`,
          networkId: n.id,
          hash,
          from: account!.evmAddress,
          to: review.to,
          direction: "out",
          type: "send",
          kind: "send",
          value: review.amount.toString(),
          symbol: review.holding.symbol,
          decimals: review.holding.decimals,
          tokenAddress: review.holding.tokenAddress,
         
          status: "pending",
          local: true,
          account: account!.evmAddress.toLowerCase(),
        });
        setSent({ hash, network: n });
      } else {
        const n = network as BtcNetwork;
        const key = await getBtcKey(account!.id, n.btcNetwork);
        const { hex, txid } = signBtc(review.built, key.privateKey);
        key.privateKey.fill(0);
        const id = await btcClient(n.btcNetwork).broadcast(hex);
        if (id !== txid) throw new Error("Broadcast returned an unexpected transaction id");
        recordTx({
          id: `${n.id}:${txid}`,
          networkId: n.id,
          hash: txid,
          from: key.address,
          to: review.to,
          direction: "out",
          type: "send",
          kind: "send",
          value: review.built.amount.toString(),
          symbol: n.nativeSymbol,
          decimals: 8,
         
          status: "pending",
          local: true,
          fee: review.built.fee.toString(),
          account: key.address,
        });
        setSent({ hash: txid, network: n });
      }
      setReview(null);
      setAmountStr("");
      setTo("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaction failed");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    const url = explorerTxUrl(sent.network, sent.hash);
    return (
      <div className="mx-auto max-w-md space-y-6 pt-10 text-center">
        <CheckCircle2 className="mx-auto size-12 text-success" />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transaction submitted</h1>
          <p className="mt-2 text-sm text-muted-foreground">It was signed on this device and broadcast to {sent.network.name}. Status updates automatically in Activity.</p>
        </div>
        <p className="break-all rounded-lg bg-muted p-3 font-mono text-xs" data-testid="tx-hash">{sent.hash}</p>
        <div className="flex justify-center gap-2">
          {url && <Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer">View on explorer <ExternalLink /></a></Button>}
          <Button asChild variant="subtle"><Link href="/activity">Activity</Link></Button>
          <Button onClick={() => setSent(null)}>Send again</Button>
        </div>
      </div>
    );
  }

  const evmNet = network.family === "evm" ? (network as EvmNetwork) : null;
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Send" description="Transactions are signed on this device. Blockchain transfers are irreversible." />
      {!network.isTestnet && <Notice tone="warning" className="mb-5" title="Mainnet: real funds">You are sending real assets. Double-check the address and network.</Notice>}
      <form onSubmit={onReview} className="space-y-5">
        <div className="space-y-2">
          <Label>Network</Label>
          <NetworkSelect networks={networks} value={network.id} onChange={(id) => { setNetId(id); setAssetSel(""); }} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="asset">Asset</Label>
          {network.family === "btc" && !account.btc ? (
            <Notice tone="warning">Bitcoin requires a recovery-phrase wallet.</Notice>
          ) : (
            <NativeSelect id="asset" value={holding?.id ?? ""} onChange={(e) => setAssetSel(e.target.value)} disabled={!assets.length}>
              {!assets.length && <option>Loading balances…</option>}
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.symbol} — {formatAmount(a.raw, a.decimals)} available
                </option>
              ))}
            </NativeSelect>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="to">Recipient {network.family === "btc" ? "Bitcoin address" : `${network.shortName} address`}</Label>
          <Input id="to" value={to} onChange={(e) => setTo(e.target.value)} placeholder={network.family === "btc" ? (network.isTestnet ? "tb1…" : "bc1…") : "0x…"} spellCheck={false} autoComplete="off" className="font-mono text-sm" aria-invalid={addrCheck ? !addrCheck.ok : undefined} />
          {addrCheck && !addrCheck.ok && <p className="text-sm text-danger" role="alert">{addrCheck.error}</p>}
          {addrCheck?.ok && addrCheck.warning && <p className="text-sm text-warning">{addrCheck.warning}</p>}
          {contractWarning && <p className="flex gap-1.5 text-sm text-warning"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{contractWarning}</p>}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="amount">Amount</Label>
            {holding && <button type="button" onClick={setMax} className="text-xs font-medium text-accent-ink">Max</button>}
          </div>
          <div className="relative">
            <Input id="amount" inputMode="decimal" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} placeholder="0.00" className="pr-20 text-lg tabular" aria-invalid={Boolean(amountErr)} />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{holding?.symbol}</span>
          </div>
          {amountErr ? <p className="text-sm text-danger">{amountErr}</p> : amount && holding?.price ? <p className="text-xs text-muted-foreground">≈ <Money value={Number(formatUnits(amount, holding.decimals)) * holding.price} reference={p.isReference} /></p> : null}
        </div>
        <div className="space-y-2">
          <Label>Network fee</Label>
          <div className="flex gap-2">
            {network.family === "evm"
              ? (["slow", "normal", "fast"] as const).map((s) => (
                  <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)} className={`flex-1 rounded-lg border px-3 py-2 text-sm capitalize ${speed === s ? "border-foreground bg-muted" : "bg-card"}`}>{s}</button>
                ))
              : ([["1", "Fast", "~10 min"], ["6", "Normal", "~1 hour"], ["144", "Slow", "~1 day"]] as const).map(([t, l, eta]) => (
                  <button key={t} type="button" aria-pressed={btcTarget === t} onClick={() => setBtcTarget(t)} className={`flex-1 rounded-lg border px-3 py-2 text-left text-sm ${btcTarget === t ? "border-foreground bg-muted" : "bg-card"}`}>
                    <span className="block">{l}</span>
                    <span className="block text-xs text-muted-foreground">{btcFees.data?.[t] ? `${Math.max(1, btcFees.data[t]).toFixed(1)} sat/vB` : "…"} · {eta}</span>
                  </button>
                ))}
          </div>
        </div>
        {error && !review && <Notice tone="danger" title="Cannot send">{error}</Notice>}
        {!review && (
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!holding || !addrCheck?.ok || !amount || Boolean(amountErr)}>
            Review
          </Button>
        )}
      </form>

      {review && (
        <Card className="mt-6" data-testid="review">
          <CardContent className="space-y-4 p-5">
            <p className="font-semibold">Review transaction</p>
            <div className="flex items-center gap-3">
              <AssetIcon symbol={review.holding.symbol} color={network.color} />
              <div>
                <p className="text-xl font-semibold tabular">{review.family === "evm" ? formatAmount(review.amount, review.holding.decimals, 8) : formatAmount(review.built.amount, 8, 8)} {review.holding.symbol}</p>
                <p className="text-xs text-muted-foreground">on {network.name}</p>
              </div>
            </div>
            <dl className="space-y-2 text-sm">
              <Row k="From" v={<span className="font-mono">{shortAddr(from ?? "", 6)}</span>} />
              <Row k="To" v={<span className="break-all font-mono">{review.to}</span>} />
              {review.family === "evm" ? (
                <>
                  <Row k="Estimated fee" v={`${formatAmount(review.prepared.estimatedFee, 18, 8)} ${evmNet!.nativeSymbol}`} />
                  <Row k="Max fee" v={`${formatAmount(review.prepared.maxFee, 18, 8)} ${evmNet!.nativeSymbol}`} />
                  {!review.holding.tokenAddress && <Row k="Max total" v={<strong>{formatAmount(review.amount + review.prepared.maxFee, 18, 8)} {evmNet!.nativeSymbol}</strong>} />}
                  <Row k="Nonce / gas limit" v={`${review.prepared.request.nonce} / ${review.prepared.gas}`} />
                </>
              ) : (
                <>
                  <Row k="Fee" v={`${review.built.fee} sats (${review.feeRate.toFixed(1)} sat/vB)`} />
                  <Row k="Change back to you" v={`${formatAmount(review.built.change, 8, 8)} ${review.holding.symbol}`} />
                  <Row k="Inputs used" v={String(review.built.inputs)} />
                </>
              )}
            </dl>
            {review.family === "evm" && review.warnings.map((w) => <Notice key={w} tone="warning">{w}</Notice>)}
            <Notice tone="warning">Confirming signs this transaction on your device and broadcasts it. It cannot be cancelled or reversed once mined.</Notice>
            {error && <Notice tone="danger">{error}</Notice>}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setReview(null)} disabled={busy}>Edit</Button>
              <Button className="flex-1" onClick={onConfirm} loading={busy} data-testid="confirm-send">Confirm & send</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-6">
      <dt className="shrink-0 text-muted-foreground">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
}

export default function SendPage() {
  return (
    <Suspense>
      <SendInner />
    </Suspense>
  );
}
