import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Minimal markdown renderer for our own legal documents (trusted, repository
 * content). Produces React elements only — no HTML injection.
 * Supports: # headings, paragraphs, > notes, - / 1. lists, | tables, **bold**, _italic_, `code`, [links](/path).
 */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_|\[[^\]]+\]\([^)]+\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${keyBase}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={k}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-muted px-1 py-0.5 text-[0.9em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith("_")) out.push(<em key={k}>{t.slice(1, -1)}</em>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(t)!;
      out.push(href.startsWith("/") ? <Link key={k} href={href} className="underline">{label}</Link> : <a key={k} href={href} rel="noopener noreferrer" target="_blank" className="underline">{label}</a>);
    }
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function renderMarkdown(src: string): ReactNode[] {
  const lines = src.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const line = lines[i];
    const key = `b${k++}`;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (/^#{1,3} /.test(line)) {
      const level = line.match(/^#+/)![0].length;
      const text = line.replace(/^#+ /, "");
      out.push(level === 1 ? <h1 key={key} className="text-3xl font-semibold tracking-tight">{inline(text, key)}</h1> : level === 2 ? <h2 key={key} className="pt-4 text-xl font-semibold tracking-tight">{inline(text, key)}</h2> : <h3 key={key} className="pt-2 font-semibold">{inline(text, key)}</h3>);
      i++;
    } else if (line.startsWith(">")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(<div key={key} role="note" className="rounded-lg bg-warning-soft p-3.5 text-sm">{inline(buf.join(" "), key)}</div>);
    } else if (/^\s*[-*] /.test(line) || /^\s*\d+\. /.test(line)) {
      const ordered = /^\s*\d+\. /.test(line);
      const items: string[] = [];
      while (i < lines.length && (ordered ? /^\s*\d+\. /.test(lines[i]) : /^\s*[-*] /.test(lines[i]))) items.push(lines[i++].replace(/^\s*([-*]|\d+\.) /, ""));
      const Tag = ordered ? "ol" : "ul";
      out.push(<Tag key={key} className={`space-y-1.5 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>{items.map((t, j) => <li key={j}>{inline(t, `${key}-${j}`)}</li>)}</Tag>);
    } else if (line.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        const cells = lines[i++].split("|").slice(1, -1).map((c) => c.trim());
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
      }
      const [head, ...body] = rows;
      out.push(
        <div key={key} className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted"><tr>{head.map((c, j) => <th key={j} className="px-3 py-2 font-medium">{inline(c, `${key}-h${j}`)}</th>)}</tr></thead>
            <tbody>{body.map((r, ri) => <tr key={ri} className="border-t">{r.map((c, j) => <td key={j} className="px-3 py-2 align-top">{inline(c, `${key}-${ri}-${j}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
    } else {
      const buf: string[] = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,3} |>|\||\s*[-*] |\s*\d+\. )/.test(lines[i])) buf.push(lines[i++]);
      out.push(<p key={key} className="leading-relaxed">{inline(buf.join(" "), key)}</p>);
    }
  }
  return out;
}
