"use client";
import { motion } from "framer-motion";
import { ArrowRight, Download, KeyRound, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { OnboardingShell } from "@/components/onboarding/shell";
import { Notice } from "@/components/ui/misc";
import { useKeyring } from "@/hooks/use-stores";

export default function Onboarding() {
  const { status } = useKeyring();
  const router = useRouter();
  useEffect(() => {
    if (status === "locked" || status === "unlocked") router.replace("/dashboard");
  }, [status, router]);
  const options = [
    { href: "/onboarding/create", icon: Plus, title: "Create a new wallet", desc: "Generate a fresh recovery phrase on this device." },
    { href: "/onboarding/import", icon: Download, title: "Import an existing wallet", desc: "Use a 12–24 word recovery phrase or a private key." },
  ];
  return (
    <OnboardingShell>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">Set up your wallet</h1>
          <p className="text-muted-foreground">No account, email or KYC. Your wallet is created and encrypted entirely in this browser.</p>
        </div>
        <div className="space-y-3">
          {options.map(({ href, icon: Icon, title, desc }) => (
            <Link key={href} href={href} className="group flex items-center gap-4 rounded-xl border bg-card p-5 transition-colors hover:bg-muted">
              <span className="grid size-11 place-items-center rounded-full bg-muted group-hover:bg-card"><Icon className="size-5" /></span>
              <span className="flex-1">
                <span className="block font-medium">{title}</span>
                <span className="block text-sm text-muted-foreground">{desc}</span>
              </span>
              <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="flex gap-3 rounded-xl bg-muted p-4"><ShieldCheck className="mt-0.5 size-4 shrink-0" /><p className="text-muted-foreground"><span className="font-medium text-foreground">Non-custodial.</span> We never see your keys or recovery phrase and cannot recover them.</p></div>
          <div className="flex gap-3 rounded-xl bg-muted p-4"><KeyRound className="mt-0.5 size-4 shrink-0" /><p className="text-muted-foreground"><span className="font-medium text-foreground">Encrypted locally.</span> AES-256-GCM with a key derived from your password.</p></div>
        </div>
        <Notice tone="warning" title="Browser wallets are not hardware wallets">
          Keys stored in a browser can be exposed by malware or malicious extensions on this device. For large amounts, use a hardware wallet.
        </Notice>
      </motion.div>
    </OnboardingShell>
  );
}
