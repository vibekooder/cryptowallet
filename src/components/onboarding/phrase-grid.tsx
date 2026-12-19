"use client";
import { Copy, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function PhraseGrid({ phrase }: { phrase: string }) {
  const [shown, setShown] = useState(false);
  const words = phrase.split(" ");
  return (
    <div className="space-y-3">
      <div className="relative">
        <ol className={cn("grid grid-cols-2 gap-2 rounded-xl border bg-card p-4 sm:grid-cols-3", !shown && "select-none blur-md")} aria-hidden={!shown}>
          {words.map((w, i) => (
            <li key={i} className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 font-mono text-sm">
              <span className="w-5 text-right text-xs text-muted-foreground">{i + 1}</span>
              <span>{w}</span>
            </li>
          ))}
        </ol>
        {!shown && (
          <div className="absolute inset-0 grid place-items-center">
            <Button variant="outline" onClick={() => setShown(true)}><Eye /> Reveal recovery phrase</Button>
          </div>
        )}
      </div>
      {shown && (
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setShown(false)}><EyeOff /> Hide</Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await navigator.clipboard.writeText(phrase);
              toast.warning("Copied. Clear your clipboard after saving it.", { description: "Other apps can read the clipboard." });
              setTimeout(() => navigator.clipboard.writeText("").catch(() => {}), 60_000);
            }}
          >
            <Copy /> Copy (clears in 60s)
          </Button>
        </div>
      )}
    </div>
  );
}
