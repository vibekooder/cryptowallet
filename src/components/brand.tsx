import Link from "next/link";
import { BRAND } from "@/lib/brand";

/** The Owlet mark: a minimal owl, just its eyes, brows and beak. Inherits the text colour. */
export function BrandMark({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path d="M7 11L14 15M41 11L34 15" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <circle cx="15.5" cy="24" r="8" fill="none" stroke="currentColor" strokeWidth="4.5" />
      <circle cx="32.5" cy="24" r="8" fill="none" stroke="currentColor" strokeWidth="4.5" />
      <circle cx="15.5" cy="24" r="3" fill="currentColor" />
      <circle cx="32.5" cy="24" r="3" fill="currentColor" />
      <path d="M20.5 34H27.5L24 40Z" fill="currentColor" />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-bold tracking-tight">
      <span className="grid size-7 place-items-center rounded-lg bg-accent text-accent-foreground">
        <BrandMark className="size-5" />
      </span>
      <span className="text-[16px]">{BRAND.name}</span>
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
