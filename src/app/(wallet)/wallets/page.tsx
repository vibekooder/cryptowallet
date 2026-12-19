"use client";
import { Download, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Badge, Dialog, DialogContent, Notice } from "@/components/ui/misc";
import { CopyButton, PageHeader } from "@/components/wallet/common";
import { useKeyring } from "@/hooks/use-stores";
import { addAccount, removeWallet, renameAccount, renameWallet, selectAccount } from "@/lib/wallet/keyring";
import { shortAddr } from "@/lib/util/format";

export default function Wallets() {
  const k = useKeyring();
  const [rename, setRename] = useState<{ kind: "wallet" | "account"; id: string; value: string } | null>(null);
  const [remove, setRemove] = useState<{ id: string; label: string } | null>(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Wallets"
        description="Each recovery phrase is a wallet; each wallet can derive many accounts."
        actions={<Button asChild variant="outline" size="sm"><Link href="/onboarding/import"><Download /> Import wallet</Link></Button>}
      />
      {k.wallets.map((w) => (
        <Card key={w.id}>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                {w.label}
                <Badge>{w.kind === "mnemonic" ? "Recovery phrase" : "Private key"}</Badge>
                {!w.backedUp && <Badge tone="danger">Not backed up</Badge>}
              </CardTitle>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" aria-label="Rename wallet" onClick={() => setRename({ kind: "wallet", id: w.id, value: w.label })}><Pencil /></Button>
              {k.wallets.length > 1 && <Button variant="ghost" size="icon" aria-label="Remove wallet" onClick={() => setRemove({ id: w.id, label: w.label })}><Trash2 /></Button>}
            </div>
          </CardHeader>
          <CardContent className="divide-y">
            {k.accounts.filter((a) => a.walletId === w.id).map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-medium">
                    {a.label} {a.id === k.selectedAccountId && <Badge tone="accent">Active</Badge>}
                    <button className="text-muted-foreground hover:text-foreground" aria-label="Rename account" onClick={() => setRename({ kind: "account", id: a.id, value: a.label })}><Pencil className="size-3.5" /></button>
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">EVM {shortAddr(a.evmAddress, 6)} <CopyButton value={a.evmAddress} label="" className="px-1" /> {a.evmPath && <span className="ml-1">{a.evmPath}</span>}</p>
                  {a.btc && <p className="font-mono text-xs text-muted-foreground">BTC {shortAddr(a.btc.mainnet, 6)} <CopyButton value={a.btc.mainnet} label="" className="px-1" /> <span className="ml-1">{a.btc.mainnetPath}</span></p>}
                </div>
                {a.id !== k.selectedAccountId && <Button size="sm" variant="subtle" onClick={() => selectAccount(a.id)}>Use</Button>}
              </div>
            ))}
            {w.kind === "mnemonic" && (
              <div className="pt-3">
                <Button variant="ghost" size="sm" onClick={async () => { selectAccount(await addAccount(w.id)); toast.success("Account added"); }}><Plus /> Add account</Button>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
      <Notice>Need a brand new recovery phrase? <Link href="/onboarding/create">Creating</Link> requires resetting this device today; add accounts to your existing wallet instead, or import another phrase.</Notice>

      <Dialog open={Boolean(rename)} onOpenChange={(o) => !o && setRename(null)}>
        <DialogContent title={`Rename ${rename?.kind}`}>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!rename) return;
              try {
                if (rename.kind === "wallet") await renameWallet(rename.id, rename.value);
                else await renameAccount(rename.id, rename.value);
                setRename(null);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Failed");
              }
            }}
          >
            <Input value={rename?.value ?? ""} maxLength={40} onChange={(e) => setRename((r) => r && { ...r, value: e.target.value })} autoFocus />
            <Button type="submit" className="w-full">Save</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(remove)} onOpenChange={(o) => { if (!o) { setRemove(null); setPw(""); } }}>
        <DialogContent title={`Remove “${remove?.label}”?`} description="This deletes its keys from this device. Funds stay on the blockchain and can be restored only with its recovery phrase or private key.">
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await removeWallet(remove!.id, pw);
                toast.success("Wallet removed from this device");
                setRemove(null);
                setPw("");
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Failed");
              } finally {
                setBusy(false);
              }
            }}
          >
            <Notice tone="danger">Make sure you have its backup before continuing.</Notice>
            <div className="space-y-2"><Label htmlFor="rm-pw">Password</Label><Input id="rm-pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
            <Button type="submit" variant="danger" className="w-full" loading={busy} disabled={!pw}>Remove wallet</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
