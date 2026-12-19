"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { OnboardingShell } from "@/components/onboarding/shell";
import { PasswordFields, passwordReady } from "@/components/onboarding/password-fields";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Notice, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/misc";
import { useKeyring } from "@/hooks/use-stores";
import { addWallet, createVault, normalizePrivateKey, resetDevice } from "@/lib/wallet/keyring";
import { describeMnemonicError } from "@/lib/wallet/mnemonic";
import { UnlockScreen } from "@/components/wallet/unlock-screen";

function ImportInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { status } = useKeyring();
  const reset = params.get("reset") === "1";
  const adding = status === "unlocked" && !reset;
  const [mode, setMode] = useState<"phrase" | "key">("phrase");
  const [phrase, setPhrase] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [pk, setPk] = useState("");
  const [label, setLabel] = useState("");
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);

  const phraseErr = phrase.trim() ? describeMnemonicError(phrase) : null;
  let pkErr: string | null = null;
  if (pk.trim()) {
    try {
      normalizePrivateKey(pk);
    } catch (e) {
      pkErr = e instanceof Error ? e.message : "Invalid key";
    }
  }
  const secretOk = mode === "phrase" ? phrase.trim() && !phraseErr : pk.trim() && !pkErr;
  const pwOk = adding || passwordReady(pw, confirm);
  const resetOk = !reset || status === "empty" || confirmReset;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const input =
        mode === "phrase"
          ? ({ kind: "mnemonic", mnemonic: phrase, backedUp: true, passphrase: passphrase || undefined, label: label || undefined } as const)
          : ({ kind: "privateKey", privateKey: normalizePrivateKey(pk), label: label || undefined } as const);
      if (adding) {
        await addWallet(input);
      } else {
        if (reset && status !== "empty") await resetDevice();
        await createVault(pw, input);
      }
      setPhrase("");
      setPk("");
      toast.success("Wallet imported");
      router.replace("/dashboard");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
      setBusy(false);
    }
  }

  // Adding a wallet needs the existing vault unlocked first (its key re-encrypts the new secret).
  if (status === "locked" && !reset) return <UnlockScreen />;

  return (
    <OnboardingShell>
      <form onSubmit={submit} className="space-y-6" autoComplete="off">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">{reset ? "Restore with recovery phrase" : adding ? "Add an existing wallet" : "Import a wallet"}</h1>
          <p className="text-sm text-muted-foreground">Your phrase or key is validated and encrypted in this browser. It is never uploaded.</p>
        </div>
        <Tabs value={mode} onValueChange={(v) => setMode(v as "phrase" | "key")}>
          <TabsList>
            <TabsTrigger value="phrase">Recovery phrase</TabsTrigger>
            <TabsTrigger value="key" disabled={reset}>Private key</TabsTrigger>
          </TabsList>
          <TabsContent value="phrase" className="mt-4 space-y-3">
            <Label htmlFor="phrase">Recovery phrase (12–24 words)</Label>
            <Textarea id="phrase" value={phrase} onChange={(e) => setPhrase(e.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" className="font-mono" aria-invalid={Boolean(phraseErr)} placeholder="word1 word2 word3 …" />
            {phraseErr && <p className="text-sm text-danger">{phraseErr}</p>}
            <button type="button" className="text-sm text-muted-foreground underline" onClick={() => setShowAdvanced((s) => !s)}>{showAdvanced ? "Hide" : "Advanced"}: BIP39 passphrase</button>
            {showAdvanced && (
              <div className="space-y-2">
                <Input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} placeholder="Optional passphrase (25th word)" />
                <p className="text-xs text-muted-foreground">Only if you set one when creating the wallet elsewhere. A wrong passphrase opens a different, empty wallet.</p>
              </div>
            )}
          </TabsContent>
          <TabsContent value="key" className="mt-4 space-y-3">
            <Label htmlFor="pk">Private key</Label>
            <Input id="pk" type="password" value={pk} onChange={(e) => setPk(e.target.value)} className="font-mono" aria-invalid={Boolean(pkErr)} placeholder="0x…" />
            {pkErr && <p className="text-sm text-danger">{pkErr}</p>}
            <p className="text-xs text-muted-foreground">Private keys import a single EVM account. Bitcoin requires a recovery phrase.</p>
          </TabsContent>
        </Tabs>
        <div className="space-y-2">
          <Label htmlFor="label">Wallet name (optional)</Label>
          <Input id="label" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Savings" />
        </div>
        {!adding && <PasswordFields pw={pw} setPw={setPw} confirm={confirm} setConfirm={setConfirm} />}
        {reset && status !== "empty" && (
          <Notice tone="danger" title="This replaces the wallet on this device">
            <label className="mt-1 flex items-start gap-2">
              <input type="checkbox" checked={confirmReset} onChange={(e) => setConfirmReset(e.target.checked)} className="mt-0.5" />
              <span>I understand the current encrypted wallet will be deleted from this browser. Wallets not backed up with their recovery phrase will be lost.</span>
            </label>
          </Notice>
        )}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!secretOk || !pwOk || !resetOk}>
          {adding ? "Add wallet" : "Import wallet"}
        </Button>
      </form>
    </OnboardingShell>
  );
}

export default function ImportWallet() {
  return (
    <Suspense>
      <ImportInner />
    </Suspense>
  );
}
