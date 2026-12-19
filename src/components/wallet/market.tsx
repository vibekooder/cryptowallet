"use client";
import { Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Change, TokenLogo } from "@/components/wallet/common";
import { useEntitlements } from "@/hooks/use-entitlements";
import type { MarketCoin } from "@/hooks/use-market";
import { usePrefs } from "@/hooks/use-stores";
import { toggleWatch, watchlistStore } from "@/lib/state/watchlist";
import { formatFiat } from "@/lib/util/format";

export function useWatchlist() {
  return useSyncExternalStore(watchlistStore.subscribe, watchlistStore.get, watchlistStore.serverSnapshot).ids;
}

export function WatchButton({ id, name }: { id: string; name: string }) {
  const ids = useWatchlist();
  const e = useEntitlements();
  const router = useRouter();
  const on = ids.includes(id);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${name} from watchlist` : `Add ${name} to watchlist`}
      onClick={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const r = toggleWatch(id, e.limits.watchlist);
        if (!r.ok) toast.error(`Your plan's watchlist holds ${e.limits.watchlist} tokens`, { description: "Remove one, or upgrade to Pro for an unlimited watchlist.", action: { label: "Plans", onClick: () => router.push("/premium") } });
        else toast.success(r.added ? `${name} added to watchlist` : `${name} removed from watchlist`);
      }}
      className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Star className={on ? "size-4 fill-accent text-accent" : "size-4"} />
    </button>
  );
}

export function CoinRow({ c, extra }: { c: MarketCoin; extra?: React.ReactNode }) {
  const { fiat } = usePrefs();
  return (
    <Link href={`/discover/${c.id}`} className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-muted">
      <span className="w-6 text-right text-xs tabular text-muted-foreground">{c.marketCapRank ?? "—"}</span>
      <TokenLogo src={c.image} symbol={c.symbol} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{c.name}</p>
        <p className="text-xs text-muted-foreground">{c.symbol}</p>
      </div>
      <div className="hidden w-28 text-right text-xs text-muted-foreground sm:block">
        <p>MCap {c.marketCap != null ? formatFiat(c.marketCap, fiat, { compact: true }) : "—"}</p>
        <p>Vol {c.volume24h != null ? formatFiat(c.volume24h, fiat, { compact: true }) : "—"}</p>
      </div>
      {extra}
      <div className="w-24 text-right">
        <p className="tabular text-sm font-medium">{c.price != null ? formatFiat(c.price, fiat) : "—"}</p>
        <Change value={c.change24h} />
      </div>
      <WatchButton id={c.id} name={c.name} />
    </Link>
  );
}

