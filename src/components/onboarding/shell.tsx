import { Logo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export function OnboardingShell({ step, total, children }: { step?: number; total?: number; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-16 items-center justify-between px-5 sm:px-8">
        <Logo />
        <div className="flex items-center gap-3">
          {step && total && (
            <div className="flex gap-1.5" aria-label={`Step ${step} of ${total}`}>
              {Array.from({ length: total }, (_, i) => (
                <span key={i} className={`h-1 w-6 rounded-full ${i < step ? "bg-foreground" : "bg-border"}`} />
              ))}
            </div>
          )}
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-5 pb-16 pt-4">{children}</main>
    </div>
  );
}
