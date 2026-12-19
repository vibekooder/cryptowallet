"use client";
import { Eye, KeyRound, Lock, ShieldCheck, Timer, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PasswordFields, passwordReady } from "@/components/onboarding/password-fields";
import { PhraseGrid } from "@/components/onboarding/phrase-grid";
import { PhraseVerifier } from "@/components/onboarding/phrase-verifier";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Badge, Dialog, DialogContent, Notice } from "@/components/ui/misc";
import { CopyButton, PageHeader } from "@/components/wallet/common";
import { useKeyring, usePrefs } from "@/hooks/use-stores";
import { prefsStore } from "@/lib/state/prefs";
import { changePassword, lock, markBackedUp, resetDevice, revealAccountPrivateKey, revealSecret } from "@/lib/wallet/keyring";

type Action = { type: "phrase" | "verify" | "pk"; walletId: string; accountId?: string } | { type: "password" } | { type: "reset" } | null;

export default function Security() {
  const k = useKeyring();
  const prefs = usePrefs();
  const router = useRouter();
  const [action, setAction] = useState<Action>(null);
  const [pw, setPw] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [resetText, setResetText] = useState("");

  function close() {
    setAction(null);
    setPw("");
    setSecret(null);
    setNewPw("");
    setConfirmPw("");
    setResetText("");
  }

  async function unlockSecret(e: React.FormEvent) {
    e.preventDefault();
    if (!action || !("walletId" in action)) return;
    setBusy(true);
    try {
      if (action.type === "pk") setSecret(await revealAccountPrivateKey(action.accountId!, pw));
      else setSecret((await revealSecret(action.walletId, pw)).value);
      setPw("");
    } catch {
      toast.error("Incorrect password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Security" description="Back up, protect and control access to your keys." />
      <Card>
        <CardHeader><CardTitle>Backups</CardTitle></CardHeader>
        <CardContent className="divide-y">
          {k.wallets.map((w) => (
            <div key={w.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="flex-1">
                <p className="flex items-center gap-2 font-medium">{w.label} {w.backedUp ? <Badge tone="success">Verified</Badge> : <Badge tone="danger">Not verified</Badge>}</p>
                <p className="text-xs text-muted-foreground">{w.kind === "mnemonic" ? "Recovery phrase wallet" : "Imported private key"}</p>
              </div>
              {w.kind === "mnemonic" && !w.backedUp && <Button size="sm" onClick={() => setAction({ type: "verify", walletId: w.id })}><ShieldCheck /> Verify backup</Button>}
              {w.kind === "mnemonic" && <Button size="sm" variant="outline" onClick={() => setAction({ type: "phrase", walletId: w.id })}><Eye /> Reveal phrase</Button>}
              {k.accounts.filter((a) => a.walletId === w.id).slice(0, w.kind === "mnemonic" ? 50 : 1).length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setAction({ type: "pk", walletId: w.id, accountId: k.accounts.find((a) => a.id === k.selectedAccountId && a.walletId === w.id)?.id ?? k.accounts.find((a) => a.walletId === w.id)!.id })}>
                  <KeyRound /> Export key
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Access</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <Timer className="size-4 text-muted-foreground" />
            <div className="flex-1"><p className="font-medium">Auto-lock</p><p className="text-sm text-muted-foreground">Wipes decrypted keys from memory after inactivity.</p></div>
            <NativeSelect className="w-40" value={prefs.autoLockMinutes} onChange={(e) => prefsStore.set({ autoLockMinutes: Number(e.target.value) })} aria-label="Auto-lock timeout">
              {[1, 5, 15, 30, 60].map((m) => <option key={m} value={m}>{m} minute{m > 1 ? "s" : ""}</option>)}
            </NativeSelect>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAction({ type: "password" })}><KeyRound /> Change password</Button>
            <Button variant="outline" onClick={() => lock()}><Lock /> Lock now</Button>
            <Button variant="ghost" className="text-danger" onClick={() => setAction({ type: "reset" })}><Trash2 /> Reset this device</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Stay safe</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p><strong className="text-foreground">Phishing.</strong> Nobody legitimate will ever ask for your recovery phrase — not support, not an airdrop, not a “wallet validation” site. Bookmark this app’s address.</p>
          <p><strong className="text-foreground">Malicious dApps.</strong> Read every signature request. Unlimited approvals, “Permit” signatures and “setApprovalForAll” can let a site drain your assets without another prompt.</p>
          <p><strong className="text-foreground">Irreversible.</strong> Blockchain transactions cannot be undone. Check the network and the full address, not just the first and last characters.</p>
          <p><strong className="text-foreground">Device security.</strong> Browser storage is encrypted but not equivalent to a hardware wallet. Keep your OS and browser updated and avoid untrusted extensions.</p>
        </CardContent>
      </Card>

      <Dialog open={action !== null} onOpenChange={(o) => !o && close()}>
        {action && "walletId" in action && (
          <DialogContent title={action.type === "phrase" ? "Recovery phrase" : action.type === "verify" ? "Verify your backup" : "Export private key"} className="sm:max-w-lg">
            {!secret ? (
              <form onSubmit={unlockSecret} className="space-y-4">
                <Notice tone="danger">Anyone who sees this can take your funds. Make sure nobody is watching your screen and no screen-sharing is active.</Notice>
                <div className="space-y-2"><Label htmlFor="sec-pw">Password</Label><Input id="sec-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus /></div>
                <Button type="submit" className="w-full" loading={busy} disabled={!pw}>Continue</Button>
              </form>
            ) : action.type === "verify" ? (
              <div className="space-y-5">
                <p className="text-sm text-muted-foreground">Check your written backup against these words, then confirm three of them.</p>
                <PhraseGrid phrase={secret} />
                <PhraseVerifier phrase={secret} onVerified={async () => { await markBackedUp(action.walletId); toast.success("Backup verified"); close(); }} />
              </div>
            ) : action.type === "phrase" ? (
              <PhraseGrid phrase={secret} />
            ) : (
              <div className="space-y-3">
                <p className="secret-blur break-all rounded-lg bg-muted p-3 font-mono text-sm" tabIndex={0}>{secret}</p>
                <CopyButton value={secret} label="Copy key" />
                <p className="text-xs text-muted-foreground">This key controls one EVM account only. It does not include Bitcoin or other accounts.</p>
              </div>
            )}
          </DialogContent>
        )}
        {action?.type === "password" && (
          <DialogContent title="Change password" description="Re-encrypts your wallet on this device with a new password.">
            <form
              className="space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await changePassword(pw, newPw);
                  toast.success("Password changed");
                  close();
                } catch {
                  toast.error("Current password is incorrect");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="space-y-2"><Label htmlFor="cur-pw">Current password</Label><Input id="cur-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
              <PasswordFields pw={newPw} setPw={setNewPw} confirm={confirmPw} setConfirm={setConfirmPw} />
              <Button type="submit" className="w-full" loading={busy} disabled={!pw || !passwordReady(newPw, confirmPw)}>Change password</Button>
            </form>
          </DialogContent>
        )}
        {action?.type === "reset" && (
          <DialogContent title="Reset this device" description="Permanently deletes every wallet stored in this browser.">
            <div className="space-y-4">
              <Notice tone="danger" title="This cannot be undone">Funds remain on the blockchain, but you will need your recovery phrases to access them again. Unverified wallets may be lost forever.</Notice>
              <div className="space-y-2"><Label htmlFor="reset-confirm">Type DELETE to confirm</Label><Input id="reset-confirm" value={resetText} onChange={(e) => setResetText(e.target.value)} /></div>
              <Button variant="danger" className="w-full" disabled={resetText !== "DELETE"} onClick={async () => { await resetDevice(); close(); router.replace("/onboarding"); }}>Delete all wallets from this device</Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
