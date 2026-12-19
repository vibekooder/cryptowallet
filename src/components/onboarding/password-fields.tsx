"use client";
import { Input, Label } from "@/components/ui/input";
import { checkPassword } from "@/lib/wallet/crypto";
import { cn } from "@/lib/utils";

export function PasswordFields({ pw, setPw, confirm, setConfirm }: { pw: string; setPw: (v: string) => void; confirm: string; setConfirm: (v: string) => void }) {
  const c = checkPassword(pw);
  const labels = ["Too weak", "Weak", "Fair", "Strong", "Very strong"];
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="new-pw">Password</Label>
        <Input id="new-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        {pw && (
          <div className="space-y-1.5">
            <div className="flex gap-1">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={cn("h-1 flex-1 rounded-full bg-border", i < c.score && (c.score >= 3 ? "bg-success" : c.score >= 2 ? "bg-warning" : "bg-danger"))} />
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{labels[c.score]}{c.issues.length ? ` — ${c.issues[0]}` : ""}</p>
          </div>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm-pw">Confirm password</Label>
        <Input id="confirm-pw" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={Boolean(confirm) && confirm !== pw} />
        {confirm && confirm !== pw && <p className="text-xs text-danger">Passwords do not match.</p>}
      </div>
    </div>
  );
}

export function passwordReady(pw: string, confirm: string) {
  return checkPassword(pw).ok && pw === confirm;
}
