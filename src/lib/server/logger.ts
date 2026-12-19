import "server-only";

/**
 * Structured logger that redacts anything that could be wallet secret material.
 * Rule: never log request bodies of signing-related endpoints; never log keys,
 * phrases, passwords, signatures or session tokens.
 */
const SENSITIVE_KEY = /(mnemonic|seed|phrase|private|secret|password|passphrase|signature|token|cookie|authorization|apikey|api_key)/i;
const HEX_KEY = /0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/g; // 32-byte hex (private keys, hashes)
const WORDY = /\b([a-z]{3,8}\s+){11,23}[a-z]{3,8}\b/g; // looks like a BIP39 phrase

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[depth]";
  if (typeof value === "string") return value.replace(HEX_KEY, "0x[redacted-32B]").replace(WORDY, "[redacted-phrase]");
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (value instanceof Error) return { name: value.name, message: redact(value.message, depth + 1) };
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
    return out;
  }
  return value;
}

function write(level: "info" | "warn" | "error", msg: string, meta?: Record<string, unknown>) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...(meta ? (redact(meta) as object) : {}) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else if (process.env.NODE_ENV !== "test") console.log(line);
}

export const log = {
  info: (m: string, meta?: Record<string, unknown>) => write("info", m, meta),
  warn: (m: string, meta?: Record<string, unknown>) => write("warn", m, meta),
  error: (m: string, meta?: Record<string, unknown>) => write("error", m, meta),
};
