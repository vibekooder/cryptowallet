"use client";
import { motion } from "framer-motion";
import { Lock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Logo } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Notice } from "@/components/ui/misc";
import { unlock, UnlockThrottledError } from "@/lib/wallet/keyring";

export function UnlockScreen() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await unlock(pw);
      setPw("");
    } catch (e) {
      if (e instanceof UnlockThrottledError) setErr(`Too many failed attempts. Try again at ${new Date(e.retryAt).toLocaleTimeString()}.`);
      else setErr(e instanceof Error ? e.message : "Unlock failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <motion.form initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} onSubmit={submit} className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <Logo />
          <div className="grid size-14 place-items-center rounded-full bg-muted"><Lock className="size-6 text-muted-foreground" /></div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
            <p className="mt-1 text-sm text-muted-foreground">Enter your password to decrypt your wallet on this device.</p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pw">Password</Label>
          <Input id="pw" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} aria-invalid={Boolean(err)} />
          {err && <p className="text-sm text-danger" role="alert">{err}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!pw}>Unlock</Button>
        <Notice>Forgot your password? It cannot be reset. <Link href="/onboarding/import?reset=1">Restore with your recovery phrase</Link> instead.</Notice>
      </motion.form>
    </div>
  );
}
