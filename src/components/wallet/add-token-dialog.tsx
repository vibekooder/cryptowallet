"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { getAddress, isAddress } from "viem";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTrigger, Notice } from "@/components/ui/misc";
import { useActiveNetworks } from "@/hooks/use-stores";
import type { EvmNetwork } from "@/lib/chains/registry";
import { publicClientFor } from "@/lib/evm/client";
import { readTokenMetadata } from "@/lib/evm/erc20";
import { prefsStore } from "@/lib/state/prefs";

/** Adds an ERC-20 by contract address; metadata is read on-chain, not typed by the user. */
export function AddTokenDialog() {
  const networks = useActiveNetworks().filter((n): n is EvmNetwork => n.family === "evm");
  const [open, setOpen] = useState(false);
  const [netId, setNetId] = useState(networks[0]?.id ?? "");
  const [addr, setAddr] = useState("");
  const [meta, setMeta] = useState<{ symbol: string; name: string; decimals: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const network = networks.find((n) => n.id === netId);

  async function lookup() {
    setErr(null);
    setMeta(null);
    if (!network || !isAddress(addr, { strict: false })) return setErr("Enter a valid token contract address.");
    setBusy(true);
    try {
      const code = await publicClientFor(network).getCode({ address: getAddress(addr) });
      if (!code || code === "0x") throw new Error("No contract exists at this address on " + network.name);
      setMeta(await readTokenMetadata(publicClientFor(network), getAddress(addr)));
    } catch (e) {
      setErr(e instanceof Error ? e.message.split("\n")[0] : "Not an ERC-20 token");
    } finally {
      setBusy(false);
    }
  }

  function add() {
    if (!network || !meta) return;
    const token = { address: getAddress(addr), ...meta };
    prefsStore.set((s) => ({
      ...s,
      customTokens: { ...s.customTokens, [network.id]: [...(s.customTokens[network.id] ?? []).filter((t) => t.address !== token.address), token] },
    }));
    toast.success(`${meta.symbol} added on ${network.shortName}`);
    setOpen(false);
    setAddr("");
    setMeta(null);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm"><Plus /> Add token</Button>
      </DialogTrigger>
      <DialogContent title="Add a custom token" description="Paste the token's contract address. Its name, symbol and decimals are read from the blockchain.">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="tok-net">Network</Label>
            <NativeSelect id="tok-net" value={netId} onChange={(e) => { setNetId(e.target.value); setMeta(null); }}>
              {networks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </NativeSelect>
          </div>
          <div className="space-y-2">
            <Label htmlFor="tok-addr">Contract address</Label>
            <Input id="tok-addr" value={addr} onChange={(e) => { setAddr(e.target.value); setMeta(null); }} placeholder="0x…" className="font-mono text-sm" />
          </div>
          {err && <p className="text-sm text-danger">{err}</p>}
          {meta && (
            <div className="rounded-lg bg-muted p-3 text-sm">
              <p className="font-medium">{meta.name} ({meta.symbol})</p>
              <p className="text-muted-foreground">{meta.decimals} decimals</p>
            </div>
          )}
          <Notice tone="warning">Anyone can create a token with any name. Scam tokens often impersonate real ones; verify the address from an official source.</Notice>
          {meta ? <Button className="w-full" onClick={add}>Add {meta.symbol}</Button> : <Button className="w-full" onClick={lookup} loading={busy}>Look up token</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
