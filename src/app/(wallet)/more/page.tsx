"use client";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { NAV, NAV_INSIGHTS, NAV2 } from "@/components/wallet/app-shell";

export default function More() {
  const items = [...NAV.slice(1).filter((n) => !["/send", "/receive", "/activity"].includes(n.href)), ...NAV_INSIGHTS, ...NAV2];
  return (
    <div className="divide-y rounded-xl border bg-card">
      {items.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className="flex items-center gap-3 px-4 py-3.5 hover:bg-muted">
          <Icon className="size-4 text-muted-foreground" />
          <span className="flex-1">{label}</span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
      ))}
    </div>
  );
}
