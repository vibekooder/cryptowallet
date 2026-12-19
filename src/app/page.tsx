import { ArrowRight, Fingerprint, Globe2, KeyRound, Layers, LockKeyhole, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { BrandMark, Logo } from "@/components/brand";
import { BRAND } from "@/lib/brand";
import { LandingCta } from "@/components/landing-cta";
import { ThemeToggle } from "@/components/theme-toggle";
import { EVM_NETWORKS } from "@/lib/chains/registry";

const features = [
  { icon: KeyRound, title: "Your keys, only on your device", body: "Recovery phrases are generated with your browser’s secure random generator and encrypted with AES-256-GCM. They are never transmitted." },
  { icon: Layers, title: "Six EVM networks and Bitcoin", body: "Ethereum, Base, Arbitrum, Optimism, Polygon and BNB Chain, plus a native SegWit Bitcoin wallet with its own keys and addresses." },
  { icon: Fingerprint, title: "Reviewed before you sign", body: "Every transaction and signature is decoded and checked for risky patterns like unlimited approvals and off-chain permits." },
  { icon: Globe2, title: "Web3 ready", body: "Connect to decentralized apps with WalletConnect and swap through a DEX aggregator, always with explicit confirmation." },
];

export default function Landing() {
  const mainnets = EVM_NETWORKS.filter((n) => !n.isTestnet);
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LandingCta compact />
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-5 pb-20 pt-16 sm:px-8 sm:pt-24">
        <div className="flex items-start justify-between gap-12">
        <div className="max-w-3xl">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" /> Non-custodial · Open architecture · No account required
          </p>
          <h1 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            A calm, precise home <br className="hidden sm:block" /> for your digital assets.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            {BRAND.name} is a self-custody wallet for Ethereum, its leading networks and Bitcoin. Send, receive, swap and connect to apps — with keys that never leave your device.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <LandingCta />
            <Link href="#security" className="inline-flex h-12 items-center gap-2 rounded-full px-6 text-[15px] font-medium text-muted-foreground hover:text-foreground">
              How security works <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
        <div className="hidden shrink-0 lg:block" aria-hidden>
          <div className="grid size-64 place-items-center rounded-[3.5rem] bg-accent text-accent-foreground shadow-[0_30px_80px_-30px_rgb(138_91_0/0.45)]">
            <BrandMark className="size-40" />
          </div>
          <p className="mt-5 text-center text-sm font-medium text-muted-foreground">{BRAND.tagline}</p>
        </div>
        </div>
        <div className="mt-16 flex flex-wrap gap-x-8 gap-y-3 text-sm text-muted-foreground">
          {[...mainnets.map((n) => ({ name: n.shortName, color: n.color })), { name: "Bitcoin", color: "#F7931A" }].map((n) => (
            <span key={n.name} className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: n.color }} />
              {n.name}
            </span>
          ))}
        </div>
      </section>

      <section className="border-y bg-muted/40">
        <div className="mx-auto grid max-w-6xl gap-px px-5 py-16 sm:grid-cols-2 sm:px-8 lg:grid-cols-4">
          {features.map(({ icon: Icon, title, body }) => (
            <div key={title} className="space-y-3 p-4">
              <Icon className="size-5" />
              <h3 className="font-medium">{title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="security" className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-2">
          <div>
            <LockKeyhole className="mb-4 size-6" />
            <h2 className="text-3xl font-semibold tracking-tight">Security, stated plainly</h2>
            <p className="mt-4 text-muted-foreground">We would rather tell you exactly what protects your funds than make promises software cannot keep.</p>
          </div>
          <ul className="space-y-5 text-sm">
            {[
              ["What we store", "Nothing secret. Optional account sync stores only public addresses, labels and preferences."],
              ["What protects your keys", "Your password, via PBKDF2 (600,000 iterations) and AES-256-GCM, plus auto-lock that wipes keys from memory."],
              ["What it is not", "A browser is not a hardware wallet. Malware or malicious extensions on an unlocked device can steal keys."],
              ["Transactions are final", "Blockchain transfers cannot be reversed. Always verify the address and network before you confirm."],
              ["Phishing", "We will never ask for your recovery phrase. Only use this wallet at the address you trust, and bookmark it."],
            ].map(([t, b]) => (
              <li key={t} className="border-b pb-5">
                <p className="font-medium">{t}</p>
                <p className="mt-1 text-muted-foreground">{b}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-8 text-xs text-muted-foreground sm:flex-row sm:justify-between sm:px-8">
          <p>{BRAND.name} is self-custody software. You alone are responsible for your recovery phrase.</p>
          <p>Not independently audited. Use testnets or small amounts.</p>
        </div>
        <nav className="mx-auto flex max-w-6xl flex-wrap gap-x-4 gap-y-1 px-5 pb-8 text-xs text-muted-foreground sm:px-8">
          <Link href="/legal/terms" className="hover:text-foreground">Terms</Link>
          <Link href="/legal/privacy" className="hover:text-foreground">Privacy</Link>
          <Link href="/legal/risk" className="hover:text-foreground">Risk disclosure</Link>
          <Link href="/legal/cookies" className="hover:text-foreground">Cookies</Link>
          <Link href="/legal/security" className="hover:text-foreground">Security</Link>
        </nav>
      </footer>
    </div>
  );
}
