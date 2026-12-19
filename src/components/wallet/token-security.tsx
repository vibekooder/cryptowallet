"use client";
import { ShieldAlert, ShieldQuestion, ShieldX } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Badge, Notice, Skeleton } from "@/components/ui/misc";
import type { TokenRiskReport } from "@/lib/security/token-risk";

/** Third-party contract security check. Never shows a "safe" badge. */
export function TokenSecurityCheck({ chainId, address }: { chainId: number; address: string }) {
  const q = useQuery({
    queryKey: ["token-security", chainId, address.toLowerCase()],
    queryFn: async () => {
      const r = await fetch(`/api/security/token?chainId=${chainId}&address=${address}`);
      const b = (await r.json()) as { available: boolean; reason?: string; report?: TokenRiskReport; error?: string };
      if (!r.ok) throw new Error(b.error ?? "Security check failed");
      return b;
    },
    staleTime: 30 * 60_000,
    retry: 0,
  });
  if (q.isLoading) return <Skeleton className="h-8" />;
  if (q.error) return <p className="text-xs text-muted-foreground">Security check failed: {(q.error as Error).message}</p>;
  if (!q.data?.available || !q.data.report) return <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><ShieldQuestion className="size-3.5" /> Security data unavailable: {q.data?.reason}</p>;
  const r = q.data.report;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {r.verdict === "high_risk" ? (
          <Badge tone="danger"><ShieldX className="size-3" /> High-risk flags</Badge>
        ) : r.verdict === "caution" ? (
          <Badge tone="warning"><ShieldAlert className="size-3" /> Caution flags</Badge>
        ) : r.verdict === "no_flags" ? (
          <Badge tone="neutral">No known red flags</Badge>
        ) : (
          <Badge tone="neutral"><ShieldQuestion className="size-3" /> Unverified</Badge>
        )}
        <span className="text-[11px] text-muted-foreground">Source: {r.source}. Automated checks cannot prove a token is safe.</span>
      </div>
      {r.findings.map((f) => (
        <Notice key={f.title} tone={f.level === "danger" ? "danger" : f.level === "warning" ? "warning" : "info"} title={f.title}>{f.detail}</Notice>
      ))}
      {r.notes.map((n) => <p key={n} className="text-xs text-muted-foreground">{n}</p>)}
    </div>
  );
}
