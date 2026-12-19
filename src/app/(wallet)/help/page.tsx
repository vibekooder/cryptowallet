"use client";
import { BookOpen, LifeBuoy, Mail, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";
import { PageHeader } from "@/components/wallet/common";
import { LEGAL_DOCS } from "@/lib/legal/docs";

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "";

const FAQ: { q: string; a: React.ReactNode }[] = [
  { q: "Can Owlet recover my wallet if I lose my recovery phrase?", a: "No. Owlet is self-custody: your recovery phrase never leaves your device and we never have a copy. If you lose both the phrase and access to this device, nobody can restore the funds. Verify your backup in Keys & backup." },
  { q: "I forgot my password.", a: "The password only unlocks the encrypted copy on this device. Use “Reset device” on the unlock screen, then import your wallet again with your recovery phrase and choose a new password." },
  { q: "Why are my balances shown as “reference only”?", a: "You are in testnet mode. Test coins have no value; Owlet shows mainnet prices for reference so charts are meaningful. Switch modes with the Testnet/Mainnet badge in the header." },
  { q: "I sent funds to the wrong network.", a: "EVM addresses are the same across Ethereum, Base, Arbitrum, Optimism, Polygon and BNB Chain, so funds sent on another EVM network are usually still yours: enable that network in Networks to see them. Funds sent to a Bitcoin address from an EVM chain (or vice versa) cannot arrive." },
  { q: "My transaction is pending for a long time.", a: "Network congestion or a low fee can delay it. Owlet tracks its status automatically. Do not send the same payment again until it confirms or is dropped." },
  { q: "What is a token approval and why should I revoke it?", a: <>Approvals let a contract move your tokens, for example a DEX router. Old or unlimited approvals are a common way funds get drained if that contract or app is compromised. Review them in the <Link href="/security-center" className="underline">Security center</Link>.</> },
  { q: "Someone from “Owlet support” asked for my recovery phrase.", a: "That is a scam. We will never ask for your recovery phrase, private key or password, and we never contact you first through direct messages." },
  { q: "Is a token safe if Owlet shows no warnings?", a: "Not necessarily. Security checks use heuristics and third-party data. They can miss new scams. Only interact with tokens and apps you have verified yourself." },
  { q: "What do Premium plans include?", a: <>Advanced analytics, recorded portfolio history, advanced alerts, unlimited wallet tracking and reports. Wallet features are always free. See <Link href="/premium" className="underline">Premium</Link>.</> },
];

export default function Help() {
  return (
    <div className="space-y-6">
      <PageHeader title="Help and support" description="Answers to common questions, safety guidance and how to reach us." />
      <Notice tone="warning" title="We will never ask for your recovery phrase">Owlet staff never need your recovery phrase, private key or password. Anyone asking for them is trying to steal your funds.</Notice>
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><LifeBuoy className="size-4" /> Frequently asked questions</CardTitle></CardHeader>
        <CardContent className="divide-y">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-3">
              <summary className="cursor-pointer list-none font-medium marker:hidden">
                <span className="mr-2 inline-block text-muted-foreground transition-transform group-open:rotate-90">›</span>{f.q}
              </summary>
              <div className="mt-2 pl-5 text-sm leading-relaxed text-muted-foreground">{f.a}</div>
            </details>
          ))}
        </CardContent>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Mail className="size-4" /> Contact support</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {SUPPORT_EMAIL ? (
              <p>Email <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">{SUPPORT_EMAIL}</a>. Include the network and transaction hash if your question is about a transaction. Never include your recovery phrase.</p>
            ) : (
              <p className="text-muted-foreground">Support contact is not configured on this server (set NEXT_PUBLIC_SUPPORT_EMAIL).</p>
            )}
            <p className="flex items-start gap-2 text-muted-foreground"><ShieldAlert className="mt-0.5 size-4 shrink-0" /> Found a security issue? See <Link href="/legal/security" className="underline">Security practices</Link> for responsible disclosure.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><BookOpen className="size-4" /> Policies</CardTitle></CardHeader>
          <CardContent>
            <ul className="grid grid-cols-2 gap-1.5 text-sm">
              {LEGAL_DOCS.map((d) => <li key={d.slug}><Link href={`/legal/${d.slug}`} className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{d.title}</Link></li>)}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">Policy texts are drafts pending legal review.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
