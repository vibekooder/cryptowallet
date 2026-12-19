"use client";
import { Link2, Plug, Unplug } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { EmptyState, Notice } from "@/components/ui/misc";
import { PageHeader } from "@/components/wallet/common";
import { disconnect, initWalletConnect, pair, projectId, wcStore } from "@/lib/walletconnect/service";

export default function Connect() {
  const wc = useSyncExternalStore(wcStore.subscribe, wcStore.get, wcStore.server);
  const [uri, setUri] = useState("");
  const [busy, setBusy] = useState(false);
  const configured = Boolean(projectId());
  useEffect(() => {
    if (configured) void initWalletConnect();
  }, [configured]);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title="Connect to dApps" description="Use WalletConnect to connect this wallet to decentralized applications." />
      {!configured ? (
        <Notice tone="info" title="WalletConnect is not configured">
          The operator must set <code>NEXT_PUBLIC_REOWN_PROJECT_ID</code> (free at dashboard.reown.com) and rebuild. Until then, dApp connections are unavailable.
        </Notice>
      ) : (
        <Card>
          <CardContent className="space-y-4 p-5">
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await pair(uri);
                  setUri("");
                  toast("Waiting for the dApp’s connection request…");
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Pairing failed");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Label htmlFor="wc-uri">WalletConnect link</Label>
              <div className="flex gap-2">
                <Input id="wc-uri" value={uri} onChange={(e) => setUri(e.target.value)} placeholder="wc:…" className="font-mono text-sm" autoComplete="off" />
                <Button type="submit" loading={busy} disabled={!uri || wc.status === "error"}><Link2 /> Connect</Button>
              </div>
              <p className="text-xs text-muted-foreground">In the dApp choose WalletConnect, then “Copy link” under the QR code and paste it here.</p>
            </form>
            {wc.status === "error" && <Notice tone="danger">{wc.error}</Notice>}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader><CardTitle>Connected apps</CardTitle></CardHeader>
        <CardContent className="divide-y">
          {wc.sessions.length ? (
            wc.sessions.map((s) => (
              <div key={s.topic} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.peer.metadata.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{s.peer.metadata.url} · expires {new Date(s.expiry * 1000).toLocaleDateString()}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => disconnect(s.topic)}><Unplug /> Disconnect</Button>
              </div>
            ))
          ) : (
            <EmptyState icon={<Plug className="size-5" />} title="No connected apps" />
          )}
        </CardContent>
      </Card>
      <Notice tone="warning" title="Before you connect">
        Only connect to sites you reached from a trusted bookmark. Connecting shares your address; every signature and transaction still needs your explicit approval here. Signatures for “Permit”, “setApprovalForAll” or unlimited approvals can drain your wallet.
      </Notice>
    </div>
  );
}
