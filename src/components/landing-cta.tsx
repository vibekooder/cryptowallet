"use client";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useKeyring } from "@/hooks/use-stores";

export function LandingCta({ compact }: { compact?: boolean }) {
  const { status } = useKeyring();
  const has = status === "locked" || status === "unlocked";
  return (
    <Button asChild size={compact ? "sm" : "lg"}>
      <Link href={has ? "/dashboard" : "/onboarding"}>
        {has ? "Open wallet" : "Get started"} {!compact && <ArrowRight />}
      </Link>
    </Button>
  );
}
