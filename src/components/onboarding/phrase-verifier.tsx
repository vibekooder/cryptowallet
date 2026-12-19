"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { pickVerificationIndices } from "@/lib/wallet/mnemonic";
import { cn } from "@/lib/utils";

/**
 * Asks for 3 random words of the phrase, each chosen from 4 options
 * (the correct word + 3 other words from the same phrase).
 */
export function PhraseVerifier({ phrase, onVerified, busy }: { phrase: string; onVerified: () => void; busy?: boolean }) {
  const words = useMemo(() => phrase.split(" "), [phrase]);
  const indices = useMemo(() => pickVerificationIndices(words.length, 3), [words.length]);
  const options = useMemo(
    () =>
      indices.map((idx) => {
        const others = words.filter((_, i) => i !== idx && words[i] !== words[idx]);
        const pool = new Set<string>([words[idx]]);
        const buf = new Uint32Array(1);
        while (pool.size < Math.min(4, others.length + 1)) {
          crypto.getRandomValues(buf);
          pool.add(others[buf[0] % others.length]);
        }
        return [...pool].sort();
      }),
    [indices, words],
  );
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [error, setError] = useState(false);
  const complete = indices.every((i) => picked[i]);
  return (
    <div className="space-y-6">
      {indices.map((idx, n) => (
        <div key={idx} className="space-y-2">
          <p className="text-sm font-medium">Word #{idx + 1}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {options[n].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => {
                  setPicked((p) => ({ ...p, [idx]: w }));
                  setError(false);
                }}
                className={cn("rounded-lg border bg-card px-3 py-2.5 font-mono text-sm transition-colors hover:bg-muted", picked[idx] === w && "border-foreground bg-muted")}
                aria-pressed={picked[idx] === w}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      ))}
      {error && <p className="text-sm text-danger" role="alert">One or more words are wrong. Check your written backup.</p>}
      <Button
        size="lg"
        className="w-full"
        disabled={!complete}
        loading={busy}
        onClick={() => {
          if (indices.every((i) => picked[i] === words[i])) onVerified();
          else setError(true);
        }}
      >
        Verify
      </Button>
    </div>
  );
}
