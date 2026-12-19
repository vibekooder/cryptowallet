import { WalletGate } from "@/components/wallet/wallet-gate";

export default function WalletLayout({ children }: { children: React.ReactNode }) {
  return <WalletGate>{children}</WalletGate>;
}
