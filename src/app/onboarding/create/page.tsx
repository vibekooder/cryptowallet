"use client";
import { BRAND } from "@/lib/brand";
import { motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { OnboardingShell } from "@/components/onboarding/shell";
import { PasswordFields, passwordReady } from "@/components/onboarding/password-fields";
import { PhraseGrid } from "@/components/onboarding/phrase-grid";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { generateMnemonic } from "@/lib/wallet/mnemonic";
import { setDraft } from "@/lib/wallet/onboarding-draft";

export default function CreateWallet() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [words, setWords] = useState<12 | 24>(12);
  const [phrase, setPhrase] = useState<string | null>(null);
  const [ack, setAck] = useState(false);

  return (
    <OnboardingShell step={step} total={3}>
      {step === 1 ? (
        <motion.form
          key="pw"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            setPhrase(generateMnemonic(words === 24 ? 256 : 128));
            setStep(2);
          }}
        >
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Create a password</h1>
            <p className="text-sm text-muted-foreground">It encrypts your wallet on this device and unlocks it. It cannot be recovered or reset by anyone.</p>
          </div>
          <PasswordFields pw={pw} setPw={setPw} confirm={confirm} setConfirm={setConfirm} />
          <fieldset className="space-y-2">
            <legend className="text-[13px] font-medium text-muted-foreground">Recovery phrase length</legend>
            <div className="flex gap-2">
              {([12, 24] as const).map((n) => (
                <button key={n} type="button" onClick={() => setWords(n)} aria-pressed={words === n} className={`rounded-full border px-4 py-1.5 text-sm ${words === n ? "border-foreground bg-muted" : ""}`}>
                  {n} words
                </button>
              ))}
            </div>
          </fieldset>
          <Button type="submit" size="lg" className="w-full" disabled={!passwordReady(pw, confirm)}>Continue</Button>
        </motion.form>
      ) : (
        <motion.div key="phrase" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">Your recovery phrase</h1>
            <p className="text-sm text-muted-foreground">Write these {words} words on paper, in order, and keep them offline. They are the only way to restore your funds.</p>
          </div>
          <PhraseGrid phrase={phrase!} />
          <Notice tone="danger" title="Never share this phrase">
            Anyone with these words controls your funds. {BRAND.name} support will never ask for it. No legitimate website will ask you to type it.
          </Notice>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-current" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>I wrote down my recovery phrase and understand that if I lose it, nobody can restore my wallet.</span>
          </label>
          <Button
            size="lg"
            className="w-full"
            disabled={!ack}
            onClick={() => {
              setDraft({ mnemonic: phrase!, password: pw });
              setPw("");
              setConfirm("");
              router.push("/onboarding/verify");
            }}
          >
            Continue to verification
          </Button>
        </motion.div>
      )}
    </OnboardingShell>
  );
}
