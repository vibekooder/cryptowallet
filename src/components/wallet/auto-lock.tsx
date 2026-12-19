"use client";
import { useEffect } from "react";
import { lock } from "@/lib/wallet/keyring";
import { useKeyring, usePrefs } from "@/hooks/use-stores";

/** Locks the vault (wiping keys from memory) after a period of inactivity. */
export function AutoLock() {
  const { status } = useKeyring();
  const { autoLockMinutes } = usePrefs();
  useEffect(() => {
    if (status !== "unlocked") return;
    let last = Date.now();
    const bump = () => (last = Date.now());
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - last > autoLockMinutes * 60_000) lock();
    }, 15_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(timer);
    };
  }, [status, autoLockMinutes]);
  return null;
}
