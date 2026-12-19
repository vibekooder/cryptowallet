"use client";
import { DropdownMenu } from "radix-ui";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Copy,
  Crown,
  Eye,
  HelpCircle,
  KeyRound,
  LayoutGrid,
  Lock,
  Network,
  PieChart,
  Plug,
  Plus,
  Settings,
  ShieldCheck,
  Star,
  Wallet,
} from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Logo } from "@/components/brand";
import { Badge } from "@/components/ui/misc";
import { ThemeToggle } from "@/components/theme-toggle";
import { useKeyring, usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { addAccount, lock, selectAccount } from "@/lib/wallet/keyring";
import { prefsStore } from "@/lib/state/prefs";
import { shortAddr } from "@/lib/util/format";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard", label: "Home", icon: LayoutGrid },
  { href: "/portfolio", label: "Portfolio", icon: PieChart },
  { href: "/activity", label: "Activity", icon: Clock },
  { href: "/send", label: "Send", icon: ArrowUpRight },
  { href: "/receive", label: "Receive", icon: ArrowDownLeft },
  { href: "/swap", label: "Swap", icon: ArrowLeftRight },
  { href: "/connect", label: "dApps", icon: Plug },
];
const NAV_INSIGHTS = [
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/watchlist", label: "Watchlist", icon: Star },
  { href: "/tracking", label: "Wallet tracking", icon: Eye },
  { href: "/security-center", label: "Security center", icon: ShieldCheck },
];
const NAV2 = [
  { href: "/networks", label: "Networks", icon: Network },
  { href: "/wallets", label: "Wallets", icon: Wallet },
  { href: "/security", label: "Keys & backup", icon: KeyRound },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/premium", label: "Premium", icon: Crown },
  { href: "/help", label: "Help", icon: HelpCircle },
];
const MOBILE = [NAV[0], NAV[3], NAV[4], NAV[2], { href: "/more", label: "More", icon: Settings }];

function NavLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof LayoutGrid; active: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
        active && "text-foreground",
      )}
    >
      {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-lg bg-muted" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
      <Icon className="relative size-4" />
      <span className="relative">{label}</span>
    </Link>
  );
}

export function AccountSwitcher() {
  const k = useKeyring();
  const acct = useSelectedAccount();
  const router = useRouter();
  if (!acct) return null;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex shrink-0 items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-2.5 text-sm hover:bg-muted" aria-label="Switch account">
        <span className="grid size-7 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-ink">{acct.label.slice(0, 1).toUpperCase()}</span>
        <span className="hidden max-w-28 truncate font-medium sm:inline">{acct.label}</span>
        <span className="hidden font-mono text-xs text-muted-foreground sm:inline">{shortAddr(acct.evmAddress)}</span>
        <ChevronDown className="size-3.5 text-muted-foreground" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className="z-50 w-72 rounded-xl border bg-card p-1.5 shadow-xl">
          {k.wallets.map((w) => (
            <div key={w.id} className="py-1">
              <p className="px-2.5 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{w.label}</p>
              {k.accounts
                .filter((a) => a.walletId === w.id)
                .map((a) => (
                  <DropdownMenu.Item
                    key={a.id}
                    onSelect={() => selectAccount(a.id)}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-muted"
                  >
                    <span className="flex-1 truncate">{a.label}</span>
                    <span className="font-mono text-xs text-muted-foreground">{shortAddr(a.evmAddress)}</span>
                    {a.id === acct.id && <Check className="size-4 text-accent-ink" />}
                  </DropdownMenu.Item>
                ))}
              {w.kind === "mnemonic" && (
                <DropdownMenu.Item
                  onSelect={async () => {
                    const id = await addAccount(w.id);
                    selectAccount(id);
                    toast.success("Account added");
                  }}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-muted-foreground outline-none data-[highlighted]:bg-muted"
                >
                  <Plus className="size-4" /> Add account
                </DropdownMenu.Item>
              )}
            </div>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item
            onSelect={() => {
              navigator.clipboard.writeText(acct.evmAddress);
              toast.success("EVM address copied");
            }}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-muted"
          >
            <Copy className="size-4" /> Copy EVM address
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => router.push("/wallets")} className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-muted">
            <Wallet className="size-4" /> Manage wallets
          </DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => lock()} className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-muted">
            <Lock className="size-4" /> Lock wallet
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function ModeToggle() {
  const p = usePrefs();
  return (
    <button
      onClick={() => {
        prefsStore.set({ testnetMode: !p.testnetMode });
        toast(p.testnetMode ? "Switched to mainnet — real funds" : "Switched to testnet mode", {
          description: p.testnetMode ? "Transactions now move real assets with real value." : "Test assets have no monetary value.",
        });
      }}
      className="rounded-full"
      title="Toggle testnet mode"
    >
      {p.testnetMode ? <Badge tone="warning">Testnet</Badge> : <Badge tone="success">Mainnet</Badge>}
    </button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const isActive = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r px-3 py-5 lg:flex">
        <div className="px-3 pb-5">
          <Logo href="/dashboard" />
        </div>
        <nav className="flex flex-col gap-0.5">
          {NAV.map((n) => (
            <NavLink key={n.href} {...n} active={isActive(n.href)} />
          ))}
        </nav>
        <div className="my-3 h-px bg-border" />
        <nav className="flex flex-col gap-0.5">
          {NAV_INSIGHTS.map((n) => (
            <NavLink key={n.href} {...n} active={isActive(n.href)} />
          ))}
        </nav>
        <div className="my-3 h-px bg-border" />
        <nav className="flex flex-col gap-0.5">
          {NAV2.map((n) => (
            <NavLink key={n.href} {...n} active={isActive(n.href)} />
          ))}
        </nav>
        <div className="mt-auto px-3 text-[11px] leading-relaxed text-muted-foreground">
          Non-custodial. Keys are encrypted on this device and never sent to a server.
        </div>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-md sm:px-6">
          <div className="lg:hidden">
            <Logo href="/dashboard" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ModeToggle />
            <ThemeToggle />
            <AccountSwitcher />
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:pb-12">{children}</main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        {MOBILE.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px] text-muted-foreground", isActive(href) && "text-foreground")}>
            <Icon className="size-5" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export { NAV, NAV_INSIGHTS, NAV2 };
