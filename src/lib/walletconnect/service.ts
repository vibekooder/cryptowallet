/**
 * WalletConnect v2 wallet side (Reown WalletKit). Client only.
 *
 * Flow: the user pastes a `wc:` pairing URI from a dApp → the dApp proposes a
 * session → the user approves which account/networks it may see → the dApp
 * sends requests (sign message, typed data, send transaction) → each request is
 * decoded, risk-checked and shown to the user, who must explicitly approve it.
 * Nothing is ever signed automatically.
 */
import { BRAND } from "@/lib/brand";
import type { WalletKitTypes } from "@reown/walletkit";
import type { SessionTypes } from "@walletconnect/types";
import { allEvmNetworks } from "@/lib/chains/registry";

export const SUPPORTED_METHODS = [
  "eth_sendTransaction",
  "personal_sign",
  "eth_signTypedData",
  "eth_signTypedData_v4",
  "wallet_switchEthereumChain",
] as const;
/** eth_sign signs arbitrary hashes (indistinguishable from transactions) and is always refused. */
export const REFUSED_METHODS = ["eth_sign", "eth_signTransaction"];
export const EVENTS = ["chainChanged", "accountsChanged"];

type Kit = Awaited<ReturnType<typeof import("@reown/walletkit").WalletKit.init>>;

export interface WcState {
  status: "idle" | "initializing" | "ready" | "unavailable" | "error";
  error?: string;
  sessions: SessionTypes.Struct[];
  proposal: WalletKitTypes.SessionProposal | null;
  requests: WalletKitTypes.SessionRequest[];
}

let kit: Kit | null = null;
let initPromise: Promise<Kit | null> | null = null;
let state: WcState = { status: "idle", sessions: [], proposal: null, requests: [] };
const listeners = new Set<() => void>();

function set(next: Partial<WcState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}
export const wcStore = {
  get: () => state,
  server: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function projectId(): string | undefined {
  return process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || undefined;
}

export async function initWalletConnect(): Promise<Kit | null> {
  if (kit) return kit;
  if (initPromise) return initPromise;
  const pid = projectId();
  if (!pid) {
    set({ status: "unavailable", error: "WalletConnect is not configured (NEXT_PUBLIC_REOWN_PROJECT_ID missing)." });
    return null;
  }
  set({ status: "initializing" });
  initPromise = (async () => {
    try {
      const [{ Core }, { WalletKit }] = await Promise.all([import("@walletconnect/core"), import("@reown/walletkit")]);
      const core = new Core({ projectId: pid });
      kit = await WalletKit.init({
        core,
        metadata: {
          name: BRAND.name,
          description: "Non-custodial wallet",
          url: window.location.origin,
          icons: [`${window.location.origin}/icon.svg`],
        },
      });
      kit.on("session_proposal", (p) => set({ proposal: p }));
      kit.on("session_request", (r) => set({ requests: [...state.requests, r] }));
      kit.on("session_delete", () => refreshSessions());
      kit.on("proposal_expire", (e) => state.proposal?.id === e.id && set({ proposal: null }));
      kit.on("session_request_expire", (e) => set({ requests: state.requests.filter((r) => r.id !== e.id) }));
      refreshSessions();
      set({ status: "ready" });
      return kit;
    } catch (e) {
      set({ status: "error", error: e instanceof Error ? e.message : "WalletConnect failed to start" });
      initPromise = null;
      return null;
    }
  })();
  return initPromise;
}

export function refreshSessions() {
  if (!kit) return;
  set({ sessions: Object.values(kit.getActiveSessions()) });
}

export async function pair(uri: string) {
  const u = uri.trim();
  if (!/^wc:[0-9a-f]{64}@2\?/.test(u)) throw new Error("This is not a valid WalletConnect v2 URI (it should start with “wc:” and come from the dApp’s QR code).");
  const k = await initWalletConnect();
  if (!k) throw new Error(state.error ?? "WalletConnect unavailable");
  await k.pair({ uri: u });
}

/** Chains we can offer to a dApp in the current mode. */
export function offerableChains(testnet: boolean): string[] {
  return allEvmNetworks()
    .filter((n) => n.isTestnet === testnet)
    .map((n) => n.id);
}

export async function approveProposal(address: `0x${string}`, chains: string[]) {
  if (!kit || !state.proposal) return;
  const { buildApprovedNamespaces } = await import("@walletconnect/utils");
  const namespaces = buildApprovedNamespaces({
    proposal: state.proposal.params,
    supportedNamespaces: {
      eip155: {
        chains,
        methods: [...SUPPORTED_METHODS],
        events: EVENTS,
        accounts: chains.map((c) => `${c}:${address}`),
      },
    },
  });
  await kit.approveSession({ id: state.proposal.id, namespaces });
  set({ proposal: null });
  refreshSessions();
}

export async function rejectProposal(reason = "USER_REJECTED") {
  if (!kit || !state.proposal) return;
  const { getSdkError } = await import("@walletconnect/utils");
  await kit.rejectSession({ id: state.proposal.id, reason: getSdkError(reason as "USER_REJECTED") });
  set({ proposal: null });
}

export async function respond(req: WalletKitTypes.SessionRequest, result: unknown) {
  if (!kit) return;
  await kit.respondSessionRequest({ topic: req.topic, response: { id: req.id, jsonrpc: "2.0", result } });
  set({ requests: state.requests.filter((r) => r.id !== req.id) });
}

export async function respondError(req: WalletKitTypes.SessionRequest, message = "User rejected the request", code = 4001) {
  if (!kit) return;
  await kit.respondSessionRequest({ topic: req.topic, response: { id: req.id, jsonrpc: "2.0", error: { code, message } } });
  set({ requests: state.requests.filter((r) => r.id !== req.id) });
}

export async function disconnect(topic: string) {
  if (!kit) return;
  const { getSdkError } = await import("@walletconnect/utils");
  await kit.disconnectSession({ topic, reason: getSdkError("USER_DISCONNECTED") });
  refreshSessions();
}

/** Emits chainChanged to the dApp after a successful wallet_switchEthereumChain. */
export async function emitChainChanged(topic: string, chainId: string) {
  if (!kit) return;
  await kit.emitSessionEvent({ topic, chainId, event: { name: "chainChanged", data: Number(chainId.split(":")[1]) } });
}
