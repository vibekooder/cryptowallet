"use client";
import { Clock, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, Notice } from "@/components/ui/misc";
import { HoldingSkeleton, NetworkSelect, PageHeader, TxRow } from "@/components/wallet/common";
import { useHistory } from "@/hooks/use-history";
import { useActiveNetworks, useSelectedAccount } from "@/hooks/use-stores";

export default function Activity() {
  const account = useSelectedAccount();
  const networks = useActiveNetworks();
  const [filter, setFilter] = useState("all");
  const shown = filter === "all" ? networks : networks.filter((n) => n.id === filter);
  const h = useHistory(account, shown);
  const [type, setType] = useState<"all" | "in" | "out">("all");
  const items = h.items.filter((t) => type === "all" || t.direction === type);
  return (
    <div>
      <PageHeader title="Activity" description="On-chain transactions for this account, read from block explorers and your own submissions." actions={<Button variant="outline" size="sm" onClick={h.refetch}><RefreshCw /> Refresh</Button>} />
      <div className="mb-4 space-y-3">
        <NetworkSelect networks={[{ id: "all", shortName: "All networks", color: "var(--muted-foreground)" } as never, ...networks]} value={filter} onChange={setFilter} />
        <div className="flex gap-2 text-sm">
          {(["all", "in", "out"] as const).map((t) => (
            <button key={t} onClick={() => setType(t)} aria-pressed={type === t} className={`rounded-full px-3 py-1 ${type === t ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted"}`}>
              {t === "all" ? "All" : t === "in" ? "Received" : "Sent"}
            </button>
          ))}
        </div>
      </div>
      {h.unavailable.length > 0 && (
        <Notice tone="info" className="mb-4" title="History not available for some networks">
          {h.unavailable.map((u) => `${u.network.shortName}: ${u.reason}`).join(" · ")}
        </Notice>
      )}
      <Card>
        <CardContent className="divide-y px-3 py-1">
          {h.isLoading && !items.length ? (
            Array.from({ length: 6 }, (_, i) => <HoldingSkeleton key={i} />)
          ) : items.length ? (
            items.map((t) => <TxRow key={t.id} tx={t} />)
          ) : (
            <EmptyState icon={<Clock className="size-5" />} title="No transactions found">Only the latest 50 transactions per network are shown.</EmptyState>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
