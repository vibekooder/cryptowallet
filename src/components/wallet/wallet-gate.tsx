"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useKeyring } from "@/hooks/use-stores";
import { SnapshotRecorder } from "./analytics";
import { AppShell } from "./app-shell";
import { UnlockScreen } from "./unlock-screen";
import { WalletConnectModal } from "./walletconnect-modal";

/** Routes inside the wallet require an unlocked vault; otherwise show unlock or onboarding. */
export function WalletGate({ children }: { children: React.ReactNode }) {
  const { status } = useKeyring();
  const router = useRouter();
  useEffect(() => {
    if (status === "empty") router.replace("/onboarding");
  }, [status, router]);
  if (status === "loading" || status === "empty") {
    return <div className="grid min-h-dvh place-items-center"><span className="size-6 animate-spin rounded-full border-2 border-muted-foreground border-r-transparent" aria-label="Loading" /></div>;
  }
  if (status === "locked") return <UnlockScreen />;
  return (
    <AppShell>
      {children}
      <WalletConnectModal />
      <SnapshotRecorder />
    </AppShell>
  );
}
