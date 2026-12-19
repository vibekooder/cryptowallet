"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { hexToBigInt, isAddressEqual, type Hex } from "viem";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge, Dialog, DialogContent, Notice } from "@/components/ui/misc";
import { useKeyring, usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { getEvmNetworkByChainId, getNetwork } from "@/lib/chains/registry";
import { publicClientFor } from "@/lib/evm/client";
import { analyzePersonalMessage, analyzeTransaction, analyzeTypedData, type RiskFinding } from "@/lib/evm/risk";
import { broadcast, prepareCall, signPrepared, type PreparedTx } from "@/lib/evm/send";
import { recordTx } from "@/lib/state/tx-store";
import { formatAmount, shortAddr } from "@/lib/util/format";
import { getEvmSigner } from "@/lib/wallet/keyring";
import {
  approveProposal,
  emitChainChanged,
  initWalletConnect,
  offerableChains,
  projectId,
  REFUSED_METHODS,
  rejectProposal,
  respond,
  respondError,
  wcStore,
} from "@/lib/walletconnect/service";

function Findings({ items }: { items: RiskFinding[] }) {
  return (
    <div className="space-y-2">
      {items.map((f) => (
        <Notice key={f.title + f.detail} tone={f.level === "danger" ? "danger" : f.level === "warning" ? "warning" : "info"} title={f.title}>
          {f.detail}
        </Notice>
      ))}
    </div>
  );
}

/** Renders pending WalletConnect proposals and requests anywhere in the app. */
export function WalletConnectModal() {
  const wc = useSyncExternalStore(wcStore.subscribe, wcStore.get, wcStore.server);
  const account = useSelectedAccount();
  const k = useKeyring();
  const prefs = usePrefs();
  const [busy, setBusy] = useState(false);

  // Restore existing sessions on load (only when configured).
  useEffect(() => {
    if (projectId()) void initWalletConnect();
  }, []);

  const req = wc.requests[0] ?? null;
  const reqChainId = req ? Number(req.params.chainId.split(":")[1]) : null;
  const reqNetwork = reqChainId ? getEvmNetworkByChainId(reqChainId) : undefined;
  const method = req?.params.request.method;
  const params = useMemo(() => (req?.params.request.params ?? []) as unknown[], [req]);

  // Which local account does the request target?
  const targetAddress = useMemo(() => {
    if (!req) return null;
    if (method === "personal_sign") return params[1] as string;
    if (method?.startsWith("eth_signTypedData")) return params[0] as string;
    if (method === "eth_sendTransaction") return (params[0] as { from: string }).from;
    return null;
  }, [req, method, params]);
  const targetAccount = targetAddress ? k.accounts.find((a) => a.evmAddress.toLowerCase() === targetAddress.toLowerCase()) : null;

  const analysis = useMemo(() => {
    if (!req) return null;
    try {
      if (method === "personal_sign") return { kind: "message" as const, ...analyzePersonalMessage(params[0] as string) };
      if (method?.startsWith("eth_signTypedData")) {
        const typed = typeof params[1] === "string" ? JSON.parse(params[1] as string) : params[1];
        return { kind: "typed" as const, typed, findings: analyzeTypedData(typed, { expectedChainId: reqChainId ?? undefined }) };
      }
      if (method === "eth_sendTransaction") {
        const tx = params[0] as { to?: string; data?: Hex; input?: Hex; value?: Hex; gas?: Hex };
        const decoded = analyzeTransaction({ to: tx.to, data: tx.data ?? tx.input, value: tx.value ? hexToBigInt(tx.value) : 0n }, { nativeSymbol: reqNetwork?.nativeSymbol });
        return { kind: "tx" as const, tx, decoded, findings: decoded.findings };
      }
    } catch {
      return { kind: "invalid" as const, findings: [{ level: "danger", title: "Malformed request", detail: "The request could not be parsed." }] as RiskFinding[] };
    }
    return null;
  }, [req, method, params, reqChainId, reqNetwork]);

  // Auto-reject methods we never support; reject requests for unsupported chains.
  useEffect(() => {
    if (!req) return;
    if (method && REFUSED_METHODS.includes(method)) {
      void respondError(req, `${method} is disabled in this wallet for your safety`, 4200);
      toast.warning(`A dApp requested ${method}, which was blocked automatically.`);
    } else if (!reqNetwork) {
      void respondError(req, "Unsupported chain", 4901);
    } else if (method === "wallet_switchEthereumChain") {
      const target = Number((params[0] as { chainId: string }).chainId);
      const n = getEvmNetworkByChainId(target);
      const allowed = n && offerableChains(prefs.testnetMode).includes(n.id);
      if (allowed) {
        void respond(req, null).then(() => emitChainChanged(req.topic, n.id));
      } else void respondError(req, "Chain not available in this session", 4902);
    }
  }, [req, method, reqNetwork, params, prefs.testnetMode]);

  // Estimate gas/fees for transaction requests.
  const txAnalysis = analysis?.kind === "tx" ? analysis : null;
  const prep = useQuery({
    queryKey: ["wc-prepare", req?.id, targetAccount?.id],
    queryFn: (): Promise<PreparedTx> =>
      prepareCall(publicClientFor(reqNetwork!), {
        from: targetAccount!.evmAddress,
        to: txAnalysis!.tx.to as `0x${string}`,
        data: txAnalysis!.tx.data ?? txAnalysis!.tx.input,
        value: txAnalysis!.tx.value ? hexToBigInt(txAnalysis!.tx.value) : 0n,
        gas: txAnalysis!.tx.gas ? hexToBigInt(txAnalysis!.tx.gas) : undefined,
      }),
    enabled: Boolean(req && txAnalysis && reqNetwork && targetAccount),
    retry: false,
    staleTime: 30_000,
  });
  const prepared = prep.data ?? null;
  const prepError = prep.error ? (prep.error as Error).message.split("\n")[0] : null;

  if (k.status !== "unlocked") return null;

  if (wc.proposal && account) {
    const p = wc.proposal.params;
    const chains = offerableChains(prefs.testnetMode);
    const verify = wc.proposal.verifyContext?.verified;
    const requiredChains = Object.values(p.requiredNamespaces ?? {}).flatMap((ns) => ns.chains ?? []);
    const unsupported = requiredChains.filter((c) => !chains.includes(c));
    return (
      <Dialog open onOpenChange={(o) => !o && rejectProposal()}>
        <DialogContent title="Connection request" description="A website wants to connect to your wallet.">
          <div className="space-y-4">
            <div className="rounded-lg bg-muted p-3">
              <p className="font-medium">{p.proposer.metadata.name}</p>
              <p className="break-all text-sm text-muted-foreground">{p.proposer.metadata.url}</p>
              {verify?.isScam ? <Badge tone="danger">Known scam</Badge> : verify?.validation === "VALID" ? <Badge tone="success">Domain verified</Badge> : verify?.validation === "INVALID" ? <Badge tone="danger">Domain mismatch</Badge> : <Badge tone="warning">Unverified domain</Badge>}
            </div>
            {verify?.isScam && <Notice tone="danger" title="This site is flagged as malicious">Reject this connection.</Notice>}
            <p className="text-sm">It will see <strong>{account.label}</strong> (<span className="font-mono">{shortAddr(account.evmAddress)}</span>) and can request signatures on {chains.map((c) => getNetwork(c)?.shortName).join(", ")}. It cannot move funds without your approval.</p>
            {unsupported.length > 0 && <Notice tone="warning">The app requires networks this wallet does not offer in the current mode ({unsupported.join(", ")}). It may not work.</Notice>}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => rejectProposal()}>Reject</Button>
              <Button
                className="flex-1"
                loading={busy}
                disabled={verify?.isScam}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await approveProposal(account.evmAddress, chains);
                    toast.success(`Connected to ${p.proposer.metadata.name}`);
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not connect");
                    await rejectProposal("UNSUPPORTED_CHAINS").catch(() => {});
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Connect
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (!req || !analysis || !reqNetwork || (method && REFUSED_METHODS.includes(method)) || method === "wallet_switchEthereumChain") return null;
  const session = wc.sessions.find((s) => s.topic === req.topic);
  const reject = () => respondError(req);

  async function approve() {
    if (!targetAccount || !req) return;
    setBusy(true);
    try {
      const signer = await getEvmSigner(targetAccount.id);
      if (analysis!.kind === "message") {
        const raw = params[0] as string;
        const sig = await signer.signMessage({ message: /^0x[0-9a-fA-F]*$/.test(raw) ? { raw: raw as Hex } : raw });
        await respond(req, sig);
      } else if (analysis!.kind === "typed") {
        const { types, domain, message, primaryType } = analysis!.typed;
        const { EIP712Domain: _d, ...rest } = types;
        void _d;
        const sig = await signer.signTypedData({ domain, types: rest, message, primaryType });
        await respond(req, sig);
      } else if (analysis!.kind === "tx" && prepared) {
        if (!isAddressEqual(prepared.request.from, targetAccount.evmAddress)) throw new Error("Sender mismatch");
        const hash = await broadcast(publicClientFor(reqNetwork!), await signPrepared(signer, prepared));
        recordTx({ id: `${reqNetwork!.id}:${hash}`, networkId: reqNetwork!.id, hash, from: targetAccount.evmAddress, to: prepared.request.to ?? "", direction: "out", type: "contract", kind: "dapp", value: (prepared.request.value ?? 0n).toString(), symbol: reqNetwork!.nativeSymbol, decimals: 18, status: "pending", local: true, account: targetAccount.evmAddress.toLowerCase() });
        await respond(req, hash);
        toast.success("Transaction submitted");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message.split("\n")[0] : "Failed");
      await respondError(req, "Request failed", 4001).catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  const danger = analysis.findings.some((f) => f.level === "danger");
  return (
    <Dialog open onOpenChange={(o) => !o && reject()}>
      <DialogContent title={method === "eth_sendTransaction" ? "Transaction request" : "Signature request"} description={`${session?.peer.metadata.name ?? "A dApp"} · ${reqNetwork.name}`} className="sm:max-w-lg">
        <div className="space-y-4">
          {!targetAccount && <Notice tone="danger">The request targets an address that is not in this wallet ({targetAddress}).</Notice>}
          {targetAccount && <p className="text-sm text-muted-foreground">Account: <span className="text-foreground">{targetAccount.label}</span> <span className="font-mono">{shortAddr(targetAccount.evmAddress)}</span></p>}
          {analysis.kind === "message" && <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-xs">{analysis.text}</pre>}
          {analysis.kind === "typed" && <pre className="max-h-56 overflow-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify({ domain: analysis.typed.domain, primaryType: analysis.typed.primaryType, message: analysis.typed.message }, null, 2)}</pre>}
          {analysis.kind === "tx" && (
            <div className="space-y-2 rounded-lg bg-muted p-3 text-sm">
              <p className="font-medium">{analysis.decoded.summary}</p>
              <p className="break-all font-mono text-xs text-muted-foreground">To: {analysis.tx.to}</p>
              {prepared && <p className="text-xs">Max network fee: {formatAmount(prepared.maxFee, 18, 8)} {reqNetwork.nativeSymbol}</p>}
              {prepError && <p className="text-xs text-danger">{prepError}</p>}
            </div>
          )}
          <Findings items={analysis.findings} />
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={reject}>Reject</Button>
            <Button variant={danger ? "danger" : "default"} className="flex-1" loading={busy} disabled={!targetAccount || (analysis.kind === "tx" && !prepared) || analysis.kind === "invalid"} onClick={approve}>
              {danger ? "Sign anyway" : method === "eth_sendTransaction" ? "Confirm" : "Sign"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
