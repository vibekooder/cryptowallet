"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import { getNetwork } from "@/lib/chains/registry";
import { publicClientFor } from "@/lib/evm/client";
import { getTxStatus } from "@/lib/evm/send";
import { btcClient } from "@/hooks/use-portfolio";
import { txStore, updateTxStatus } from "@/lib/state/tx-store";
import { useQueryClient } from "@tanstack/react-query";

/** Polls pending transactions sent from this app and updates their status. */
export function TxTracker() {
  const qc = useQueryClient();
  useEffect(() => {
    let stopped = false;
    async function tick() {
      const pending = txStore.get().items.filter((t) => t.status === "pending");
      for (const t of pending) {
        const n = getNetwork(t.networkId);
        if (!n) continue;
        try {
          if (n.family === "evm") {
            const s = await getTxStatus(publicClientFor(n), t.hash as `0x${string}`);
            if (s.status === "confirmed" || s.status === "failed") {
              const block = await publicClientFor(n).getBlock({ blockNumber: s.blockNumber! }).catch(() => null);
              updateTxStatus(t.id, s.status, { blockNumber: Number(s.blockNumber), timestamp: block ? Number(block.timestamp) * 1000 : Date.now() });
              if (s.status === "confirmed") toast.success(`Transaction confirmed on ${n.shortName}`);
              else toast.error(`Transaction failed on ${n.shortName}`, { description: "It was mined but reverted. Network fees were still charged." });
              qc.invalidateQueries({ queryKey: ["holdings", n.id] });
              qc.invalidateQueries({ queryKey: ["history", n.id] });
            } else if (s.status === "not_found" && Date.now() - t.timestamp > 30 * 60_000 && t.timestamp) {
              updateTxStatus(t.id, "dropped");
            }
          } else {
            const s = await btcClient(n.btcNetwork).txStatus(t.hash);
            if (s.confirmed) {
              updateTxStatus(t.id, "confirmed", { blockNumber: s.block_height, timestamp: (s.block_time ?? 0) * 1000 });
              toast.success("Bitcoin transaction confirmed");
              qc.invalidateQueries({ queryKey: ["holdings", n.id] });
            }
          }
        } catch {
          /* transient network errors: retry next tick */
        }
      }
      if (!stopped) setTimeout(tick, 6000);
    }
    const t = setTimeout(tick, 2000);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
  }, [qc]);
  return null;
}
