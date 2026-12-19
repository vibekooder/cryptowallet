"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, CheckCircle2, ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";
import { encodeFunctionData, erc20Abi, formatUnits, type Hex } from "viem";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Notice } from "@/components/ui/misc";
import { NetworkSelect, PageHeader } from "@/components/wallet/common";
import { tokensFor, useValuedPortfolio } from "@/hooks/use-portfolio";
import { usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { allEvmNetworks, explorerTxUrl, type EvmNetwork } from "@/lib/chains/registry";
import { publicClientFor } from "@/lib/evm/client";
import { analyzeTransaction } from "@/lib/evm/risk";
import { broadcast, prepareCall, signPrepared, type PreparedTx } from "@/lib/evm/send";
import { recordTx } from "@/lib/state/tx-store";
import { formatAmount, parseAmount } from "@/lib/util/format";
import { getEvmSigner } from "@/lib/wallet/keyring";

const NATIVE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE" as const;

interface SwapToken {
  address: `0x${string}`;
  symbol: string;
  decimals: number;
}

interface ZeroExQuote {
  buyAmount: string;
  minBuyAmount: string;
  sellAmount: string;
  totalNetworkFee?: string;
  issues?: { allowance: { actual: string; spender: `0x${string}` } | null; balance: { actual: string; expected: string } | null };
  transaction?: { to: `0x${string}`; data: Hex; gas: string; value: string };
  route?: { fills: { source: string; proportionBps: string }[] };
}

export default function Swap() {
  const account = useSelectedAccount();
  const prefs = usePrefs();
  const all = allEvmNetworks().filter((n) => !n.isTestnet && n.swapSupported && !prefs.hiddenNetworks.includes(n.id));
  const [netId, setNetId] = useState(all[0]?.id ?? "");
  const network = all.find((n) => n.id === netId) ?? all[0];
  const p = useValuedPortfolio(account);
  const tokens: SwapToken[] = useMemo(
    () => (network ? [{ address: NATIVE, symbol: network.nativeSymbol, decimals: 18 }, ...tokensFor(network, prefs.customTokens).map((t) => ({ address: t.address, symbol: t.symbol, decimals: t.decimals }))] : []),
    [network, prefs.customTokens],
  );
  const [sell, setSell] = useState<string>(NATIVE);
  const [buy, setBuy] = useState<string>("");
  const [amountStr, setAmountStr] = useState("");
  const [slippage, setSlippage] = useState(50);
  const [quoteState, setQuoteState] = useState<{ key: string; quote: ZeroExQuote; prepared: PreparedTx | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // Quotes are only valid for the exact inputs they were requested with.
  const formKey = JSON.stringify([netId, sell, buy, amountStr, slippage]);
  const quote = quoteState?.key === formKey ? quoteState.quote : null;
  const prepared = quoteState?.key === formKey ? quoteState.prepared : null;
  const sellTok = tokens.find((t) => t.address === sell) ?? tokens[0];
  const buyTok = tokens.find((t) => t.address === buy) ?? tokens.find((t) => t.address !== sellTok?.address);
  const amount = sellTok ? parseAmount(amountStr, sellTok.decimals) : null;
  const sellHolding = p.valued.find((h) => h.network.id === network?.id && (sellTok?.address === NATIVE ? h.isNative : h.tokenAddress?.toLowerCase() === sellTok?.address.toLowerCase()));

  const availability = useQuery({
    queryKey: ["swap-availability", network?.chainId],
    queryFn: async () => (await (await fetch(`/api/swap/availability?chainId=${network!.chainId}`)).json()) as { available: boolean; reason?: string },
    enabled: Boolean(network) && !prefs.testnetMode,
  });


  const qs = (kind: string) =>
    `/api/swap/${kind}?${new URLSearchParams({ chainId: String(network!.chainId), sellToken: sellTok!.address, buyToken: buyTok!.address, sellAmount: amount!.toString(), taker: account!.evmAddress, slippageBps: String(slippage) })}`;

  const price = useQuery({
    queryKey: ["swap-price", network?.chainId, sellTok?.address, buyTok?.address, amount?.toString(), slippage],
    queryFn: async () => {
      const r = await fetch(qs("price"));
      const b = await r.json();
      if (!r.ok) throw new Error(b.error ?? "No price available");
      return b as ZeroExQuote;
    },
    enabled: Boolean(availability.data?.available && amount && amount > 0n && sellTok && buyTok && account),
    retry: false,
    staleTime: 15_000,
  });

  if (prefs.testnetMode) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader title="Swap" />
        <Notice tone="info" title="Swaps are unavailable in testnet mode">
          DEX aggregators route through real liquidity on mainnets only, and there is no testnet liquidity to swap against. Switch to mainnet mode (top bar) to swap real assets. Swaps use the 0x Swap API and always require your explicit confirmation.
        </Notice>
      </div>
    );
  }
  if (!network || !account) return null;

  async function getQuote() {
    setBusy("quote");
    setError(null);
    try {
      const r = await fetch(qs("quote"));
      const q = (await r.json()) as ZeroExQuote & { error?: string };
      if (!r.ok) throw new Error(q.error ?? "Quote failed");
      if (q.issues?.balance) throw new Error(`Insufficient ${sellTok!.symbol} balance.`);
      setQuoteState({ key: formKey, quote: q, prepared: null });
      if (!q.issues?.allowance) await prepareSwap(q);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Quote failed");
    } finally {
      setBusy(null);
    }
  }

  async function prepareSwap(q: ZeroExQuote) {
    const client = publicClientFor(network as EvmNetwork);
    const prep = await prepareCall(client, { from: account!.evmAddress, to: q.transaction!.to, data: q.transaction!.data, value: BigInt(q.transaction!.value), gas: (BigInt(q.transaction!.gas) * 120n) / 100n });
    const cleared = { ...q, issues: q.issues ? { ...q.issues, allowance: null } : undefined };
    setQuoteState({ key: formKey, quote: cleared, prepared: prep });
  }

  async function approve() {
    if (!quote?.issues?.allowance) return;
    setBusy("approve");
    setError(null);
    try {
      const client = publicClientFor(network as EvmNetwork);
      // Approve exactly the amount being sold — never an unlimited allowance.
      const data = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [quote.issues.allowance.spender, amount!] });
      const prep = await prepareCall(client, { from: account!.evmAddress, to: sellTok!.address, data });
      const signer = await getEvmSigner(account!.id);
      const hash = await broadcast(client, await signPrepared(signer, prep));
      recordTx({ id: `${network.id}:${hash}`, networkId: network.id, hash, from: account!.evmAddress, to: sellTok!.address, direction: "out", type: "approve", kind: "approve", value: "0", symbol: sellTok!.symbol, decimals: sellTok!.decimals, status: "pending", local: true, account: account!.evmAddress.toLowerCase() });
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 180_000 });
      if (receipt.status !== "success") throw new Error("Approval failed on-chain");
      await prepareSwap(quote);
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : "Approval failed");
    } finally {
      setBusy(null);
    }
  }

  async function execute() {
    if (!prepared || !quote) return;
    setBusy("swap");
    setError(null);
    try {
      const signer = await getEvmSigner(account!.id);
      const hash = await broadcast(publicClientFor(network as EvmNetwork), await signPrepared(signer, prepared));
      recordTx({ id: `${network.id}:${hash}`, networkId: network.id, hash, from: account!.evmAddress, to: quote.transaction!.to, direction: "out", type: "swap", kind: "swap", value: amount!.toString(), symbol: sellTok!.symbol, decimals: sellTok!.decimals, status: "pending", local: true, account: account!.evmAddress.toLowerCase() });
      setDone(hash);
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : "Swap failed");
    } finally {
      setBusy(null);
    }
  }

  if (done) {
    const url = explorerTxUrl(network, done);
    return (
      <div className="mx-auto max-w-md space-y-5 pt-10 text-center">
        <CheckCircle2 className="mx-auto size-12 text-success" />
        <h1 className="text-2xl font-semibold">Swap submitted</h1>
        <p className="break-all font-mono text-xs">{done}</p>
        <div className="flex justify-center gap-2">
          {url && <Button asChild variant="outline"><a href={url} target="_blank" rel="noopener noreferrer">Explorer <ExternalLink /></a></Button>}
          <Button onClick={() => { setDone(null); setAmountStr(""); }}>New swap</Button>
        </div>
      </div>
    );
  }

  const shown = quote ?? price.data;
  const risk = prepared ? analyzeTransaction({ to: prepared.request.to, data: prepared.request.data, value: prepared.request.value }, { nativeSymbol: network.nativeSymbol }) : null;
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Swap" description="Best-price routing across decentralized exchanges via the 0x Swap API." />
      {availability.data && !availability.data.available ? (
        <Notice tone="info" title="Swaps unavailable">{availability.data.reason}</Notice>
      ) : (
        <div className="space-y-5">
          <NetworkSelect networks={all} value={network.id} onChange={(id) => { setNetId(id); setSell(NATIVE); setBuy(""); }} />
          <Card>
            <CardContent className="space-y-3 p-5">
              <Label htmlFor="sell-amt">You pay</Label>
              <div className="flex gap-2">
                <Input id="sell-amt" inputMode="decimal" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} placeholder="0.0" className="text-lg tabular" />
                <NativeSelect className="w-36" value={sellTok?.address} onChange={(e) => setSell(e.target.value)} aria-label="Sell token">
                  {tokens.map((t) => <option key={t.address} value={t.address}>{t.symbol}</option>)}
                </NativeSelect>
              </div>
              {sellHolding && <p className="text-xs text-muted-foreground">Balance: {formatAmount(sellHolding.raw, sellHolding.decimals)} {sellHolding.symbol}</p>}
              <div className="flex justify-center"><span className="grid size-8 place-items-center rounded-full border bg-card"><ArrowDown className="size-4" /></span></div>
              <Label>You receive (estimated)</Label>
              <div className="flex gap-2">
                <div className="flex h-11 flex-1 items-center rounded-lg border bg-muted px-3.5 text-lg tabular">{shown && buyTok ? formatAmount(BigInt(shown.buyAmount), buyTok.decimals, 6) : price.isFetching ? "…" : "0.0"}</div>
                <NativeSelect className="w-36" value={buyTok?.address} onChange={(e) => setBuy(e.target.value)} aria-label="Buy token">
                  {tokens.filter((t) => t.address !== sellTok?.address).map((t) => <option key={t.address} value={t.address}>{t.symbol}</option>)}
                </NativeSelect>
              </div>
              {price.isError && <p className="text-sm text-danger">{(price.error as Error).message}</p>}
            </CardContent>
          </Card>
          <div className="space-y-2">
            <Label>Max slippage</Label>
            <div className="flex gap-2">
              {[10, 50, 100, 300].map((b) => (
                <button key={b} onClick={() => setSlippage(b)} aria-pressed={slippage === b} className={`rounded-full border px-3 py-1 text-sm ${slippage === b ? "border-foreground bg-muted" : "bg-card"}`}>{b / 100}%</button>
              ))}
            </div>
            {slippage >= 300 && <p className="text-xs text-warning">High slippage exposes you to front-running (MEV) losses.</p>}
          </div>
          {shown && sellTok && buyTok && amount && (
            <Card>
              <CardContent className="space-y-2 p-5 text-sm">
                <Row k="Rate" v={`1 ${sellTok.symbol} ≈ ${(Number(formatUnits(BigInt(shown.buyAmount), buyTok.decimals)) / Number(formatUnits(amount, sellTok.decimals))).toPrecision(6)} ${buyTok.symbol}`} />
                <Row k="Minimum received" v={`${formatAmount(BigInt(shown.minBuyAmount), buyTok.decimals)} ${buyTok.symbol}`} />
                {shown.totalNetworkFee && <Row k="Estimated network fee" v={`${formatAmount(BigInt(shown.totalNetworkFee), 18, 6)} ${network.nativeSymbol}`} />}
                {shown.route?.fills?.length ? <Row k="Route" v={shown.route.fills.map((f) => `${f.source} ${Number(f.proportionBps) / 100}%`).join(", ")} /> : null}
                {prepared && <Row k="Max network fee" v={`${formatAmount(prepared.maxFee, 18, 6)} ${network.nativeSymbol}`} />}
                {risk?.findings.filter((f) => f.level !== "info").map((f) => <Notice key={f.title} tone={f.level === "danger" ? "danger" : "warning"} title={f.title}>{f.detail}</Notice>)}
              </CardContent>
            </Card>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
          {!quote ? (
            <Button size="lg" className="w-full" onClick={getQuote} loading={busy === "quote"} disabled={!price.data || !amount}>Review swap</Button>
          ) : quote.issues?.allowance ? (
            <div className="space-y-2">
              <Notice>First, allow the 0x AllowanceHolder contract to spend exactly {amountStr} {sellTok?.symbol}. This is a separate on-chain transaction.</Notice>
              <Button size="lg" className="w-full" onClick={approve} loading={busy === "approve"}>Approve {sellTok?.symbol}</Button>
            </div>
          ) : (
            <Button size="lg" className="w-full" onClick={execute} loading={busy === "swap"} disabled={!prepared}>Confirm swap</Button>
          )}
          <p className="text-center text-xs text-muted-foreground">Prices move. If the price changes by more than your slippage, the swap reverts and only the network fee is spent.</p>
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-6">
      <span className="text-muted-foreground">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}
