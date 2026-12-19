import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/brand";
import { LEGAL_DOCS } from "@/lib/legal/docs";
import { renderMarkdown } from "@/lib/legal/markdown";

export const dynamicParams = false;

export function generateStaticParams() {
  return LEGAL_DOCS.map((d) => ({ doc: d.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  return { title: LEGAL_DOCS.find((d) => d.slug === doc)?.title ?? "Legal" };
}

export default async function LegalDoc({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const meta = LEGAL_DOCS.find((d) => d.slug === doc);
  if (!meta) notFound();
  // Source of truth: docs/legal/*.md (reviewed by counsel), rendered at build time.
  const md = await readFile(path.join(process.cwd(), "docs", "legal", `${meta.slug}.md`), "utf8");
  return (
    <div className="min-h-dvh">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <Logo href="/" />
          <Link href="/help" className="text-sm text-muted-foreground hover:text-foreground">Help</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-5 py-10 text-[15px]">{renderMarkdown(md)}</main>
      <footer className="border-t">
        <nav className="mx-auto flex max-w-3xl flex-wrap gap-x-4 gap-y-1 px-5 py-6 text-xs text-muted-foreground">
          {LEGAL_DOCS.map((d) => <Link key={d.slug} href={`/legal/${d.slug}`} className={d.slug === meta.slug ? "text-foreground" : "hover:text-foreground"}>{d.title}</Link>)}
        </nav>
      </footer>
    </div>
  );
}
