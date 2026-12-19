"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { OnboardingShell } from "@/components/onboarding/shell";
import { PhraseVerifier } from "@/components/onboarding/phrase-verifier";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { createVault } from "@/lib/wallet/keyring";
import { clearDraft, getDraft } from "@/lib/wallet/onboarding-draft";

export default function VerifyPhrase() {
  const router = useRouter();
  const [draft] = useState(getDraft);
  const [busy, setBusy] = useState(false);

  async function finish(backedUp: boolean) {
    if (!draft) return;
    setBusy(true);
    try {
      await createVault(draft.password, { kind: "mnemonic", mnemonic: draft.mnemonic, backedUp, label: "Main wallet" });
      clearDraft();
      toast.success("Wallet created");
      router.replace("/dashboard");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create wallet");
      setBusy(false);
    }
  }

  if (!draft) {
    return (
      <OnboardingShell>
        <div className="space-y-4">
          <h1 className="text-2xl font-semibold tracking-tight">Nothing to verify</h1>
          <p className="text-sm text-muted-foreground">For your safety the unverified phrase is kept only in memory and was cleared. Start again to create a new wallet.</p>
          <Button asChild><Link href="/onboarding/create">Create wallet</Link></Button>
        </div>
      </OnboardingShell>
    );
  }
  return (
    <OnboardingShell step={3} total={3}>
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Verify your recovery phrase</h1>
          <p className="text-sm text-muted-foreground">Select the correct word for each position, using your written backup.</p>
        </div>
        <PhraseVerifier phrase={draft.mnemonic} onVerified={() => finish(true)} busy={busy} />
        <Notice tone="warning">
          You can <button className="underline" onClick={() => finish(false)} disabled={busy}>skip verification</button>, but the wallet will be marked as not backed up until you verify it in Security settings.
        </Notice>
      </div>
    </OnboardingShell>
  );
}
