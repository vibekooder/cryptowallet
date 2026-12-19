"use client";
import { ArrowDownLeft, ArrowUpRight, Check, Copy, ExternalLink, FileCode2, Repeat } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AssetIcon, NetworkDot } from "@/components/brand";
import { Badge, Skeleton } from "@/components/ui/misc";
import type { ValuedHolding } from "@/hooks/use-portfolio";
import { usePrefs } from "@/hooks/use-stores";
import { explorerTxUrl, getNetwork, type Network } from "@/lib/chains/registry";
import type { HistoryItem } from "@/lib/history/types";
import { formatAmount, formatFiat, formatPct, relativeTime, shortAddr } from "@/lib/util/format";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground", className)}
      aria-label={label}
    >
      {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      {done ? "Copied" : label}
    </button>
  );
}

export function Money({ value, className, reference }: { value: number | undefined; className?: string; reference?: boolean }) {
  const { fiat, hideBalances } = usePrefs();
  if (value === undefined) return <span className={cn("text-muted-foreground", className)}>—</span>;
  return (
    <span className={cn("tabular", reference && "text-muted-foreground", className)} title={reference ? "Reference value using mainnet prices — testnet assets have no market value" : undefined}>
      {hideBalances ? "••••" : formatFiat(value, fiat)}
    </span>
  );
}

export function Change({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-xs text-muted-foreground">—</span>;
  return <span className={cn("tabular text-xs font-medium", value >= 0 ? "text-success" : "text-danger")}>{formatPct(value)}</span>;
}

export function NetworkLabel({ network, className }: { network: Network; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <NetworkDot color={network.color} />
      {network.shortName}
    </span>
  );
}

export function HoldingRow({ h, reference, link = true }: { h: ValuedHolding; reference: boolean; link?: boolean }) {
  const { hideBalances } = usePrefs();
  const Wrap = link ? Link : "div";
  return (
    <Wrap href={`/assets/${encodeURIComponent(h.id)}`} className={cn("flex items-center gap-3 rounded-lg px-2 py-3 transition-colors", link && "hover:bg-muted")}>
      <AssetIcon symbol={h.symbol} color={h.isNative ? h.network.color : "#2775CA"} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{h.name}</p>
        <NetworkLabel network={h.network} />
      </div>
      <div className="text-right">
        <p className="tabular font-medium">{hideBalances ? "••••" : formatAmount(h.raw, h.decimals)} <span className="text-muted-foreground">{h.symbol}</span></p>
        <p className="flex items-center justify-end gap-2 text-xs">
          <Money value={h.value} reference={reference} />
          <Change value={h.change24h} />
        </p>
      </div>
    </Wrap>
  );
}

/** Remote token logo (CoinGecko CDN), with a lettered fallback. */
export function TokenLogo({ src, symbol, size = 32 }: { src: string | null | undefined; symbol: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <AssetIcon symbol={symbol} color="#6b7280" size={size} />;
  // eslint-disable-next-line @next/next/no-img-element -- remote logos from many hosts; no optimisation needed
  return <img src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="shrink-0 rounded-full bg-muted" style={{ width: size, height: size }} />;
}

export function Sparkline({ values, width = 96, height = 28 }: { values: number[] | null | undefined; width?: number; height?: number }) {
  if (!values || values.length < 2) return <span className="text-xs text-muted-foreground">—</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const d = values.map((v, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)},${(height - 2 - ((v - min) / span) * (height - 4)).toFixed(1)}`).join(" ");
  const up = values.at(-1)! >= values[0];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <path d={d} fill="none" stroke={up ? "var(--success)" : "var(--danger)"} strokeWidth={1.5} />
    </svg>
  );
}

export function HoldingSkeleton() {
  return (
    <div className="flex items-center gap-3 px-2 py-3">
      <Skeleton className="size-9 rounded-full" />
      <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-3 w-16" /></div>
      <div className="space-y-2"><Skeleton className="h-3.5 w-24" /><Skeleton className="ml-auto h-3 w-14" /></div>
    </div>
  );
}

const STATUS_TONE = { pending: "warning", confirmed: "success", failed: "danger", dropped: "neutral" } as const;

export function TxRow({ tx }: { tx: HistoryItem }) {
  const n = getNetwork(tx.networkId);
  const { hideBalances } = usePrefs();
  if (!n) return null;
  const Icon = tx.type === "contract" ? FileCode2 : tx.type === "swap" ? Repeat : tx.direction === "in" ? ArrowDownLeft : ArrowUpRight;
  const url = explorerTxUrl(n, tx.hash);
  const label = tx.type === "contract" ? (tx.method ? `Contract · ${tx.method}` : "Contract interaction") : tx.type === "swap" ? "Swap" : tx.type === "approve" ? "Approval" : tx.direction === "in" ? "Received" : tx.direction === "self" ? "Self transfer" : "Sent";
  return (
    <div className="flex items-center gap-3 px-2 py-3">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-muted", tx.direction === "in" && "bg-success-soft text-success")}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-medium">
          {label}
          {tx.status !== "confirmed" && <Badge tone={STATUS_TONE[tx.status]}>{tx.status === "pending" ? "Pending" : tx.status === "failed" ? "Failed" : "Dropped"}</Badge>}
        </p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <NetworkLabel network={n} />
          <span>·</span>
          <span>{tx.direction === "in" ? `from ${shortAddr(tx.from)}` : `to ${shortAddr(tx.to || "—")}`}</span>
          <span>·</span>
          <span title={tx.timestamp ? new Date(tx.timestamp).toLocaleString() : undefined}>{relativeTime(tx.timestamp)}</span>
        </p>
      </div>
      <div className="text-right">
        <p className={cn("tabular text-sm font-medium", tx.direction === "in" && "text-success")}>
          {hideBalances ? "••••" : `${tx.direction === "in" ? "+" : tx.direction === "out" && tx.value !== "0" ? "−" : ""}${formatAmount(BigInt(tx.value || "0"), tx.decimals)} ${tx.symbol}`}
        </p>
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">
            {shortAddr(tx.hash, 4)} <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="font-mono text-xs text-muted-foreground" title={tx.hash}>{shortAddr(tx.hash, 4)}</span>
        )}
      </div>
    </div>
  );
}

export function NetworkSelect({ networks, value, onChange, id }: { networks: Network[]; value: string; onChange: (id: string) => void; id?: string }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" id={id}>
      {networks.map((n) => (
        <button
          key={n.id}
          type="button"
          role="radio"
          aria-checked={value === n.id}
          onClick={() => onChange(n.id)}
          className={cn("inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-sm transition-colors hover:bg-muted", value === n.id && "border-foreground bg-muted")}
        >
          <NetworkDot color={n.color} />
          {n.shortName}
        </button>
      ))}
    </div>
  );
}
