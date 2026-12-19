import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground">
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M5 6l7 13 7-13" />
        </svg>
      </span>
      <span className="text-[15px]">Vault</span>
    </Link>
  );
}

export function NetworkDot({ color, className = "" }: { color: string; className?: string }) {
  return <span className={`inline-block size-2 shrink-0 rounded-full ${className}`} style={{ background: color }} aria-hidden />;
}

export function AssetIcon({ symbol, color, size = 36 }: { symbol: string; color: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full text-[11px] font-semibold text-white"
      style={{ width: size, height: size, background: `color-mix(in oklch, ${color} 85%, black)` }}
      aria-hidden
    >
      {symbol.replace(/^t/, "").slice(0, 4)}
    </span>
  );
}
