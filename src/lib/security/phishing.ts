/**
 * Local phishing heuristics for website addresses. These catch common
 * patterns (look-alike domains, punycode, raw IPs, bait keywords); they do not
 * prove that a site is safe, and a clean result is reported as "no signs found".
 */
export interface SiteFinding {
  level: "danger" | "warning" | "info";
  title: string;
  detail: string;
}

/** Well-known crypto brands and their official registrable domains. */
const BRANDS: Record<string, string[]> = {
  metamask: ["metamask.io"],
  uniswap: ["uniswap.org", "app.uniswap.org"],
  opensea: ["opensea.io"],
  coinbase: ["coinbase.com"],
  binance: ["binance.com"],
  phantom: ["phantom.app", "phantom.com"],
  walletconnect: ["walletconnect.com", "walletconnect.org", "reown.com"],
  ledger: ["ledger.com"],
  trezor: ["trezor.io"],
  aave: ["aave.com"],
  curve: ["curve.fi", "curve.finance"],
  lido: ["lido.fi"],
  arbitrum: ["arbitrum.io", "arbitrum.foundation"],
  optimism: ["optimism.io"],
  polygon: ["polygon.technology"],
  etherscan: ["etherscan.io"],
  blur: ["blur.io"],
  pancakeswap: ["pancakeswap.finance"],
  kraken: ["kraken.com"],
  rabby: ["rabby.io"],
  safe: ["safe.global"],
};

const BAIT = ["claim", "airdrop", "reward", "giveaway", "free-mint", "freemint", "bonus", "verify-wallet", "walletverify", "validate", "restore", "recover", "unlock", "migration", "sync-wallet", "rectify", "connect-wallet"];
const RISKY_TLDS = ["zip", "mov", "xyz", "top", "click", "icu", "buzz", "rest", "cfd", "sbs", "lol", "gq", "tk", "ml", "cf", "ga", "live", "monster", "quest"];
const CONFUSABLES: Record<string, string> = { "0": "o", "1": "l", "3": "e", "5": "s", "7": "t", "4": "a", "rn": "m", "vv": "w" };

function deconfuse(s: string) {
  let out = s;
  for (const [k, v] of Object.entries(CONFUSABLES)) out = out.split(k).join(v);
  return out;
}

/** Levenshtein distance (small strings only). */
export function editDistance(a: string, b: string) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** Approximates the registrable domain (last two labels; good enough for brand matching). */
function registrable(host: string) {
  const parts = host.split(".");
  return parts.slice(-2).join(".");
}

export function normalizeUrl(input: string): URL | null {
  const raw = input.trim();
  if (!raw || raw.length > 2048) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
}

export function analyzeSite(input: string): { host: string | null; findings: SiteFinding[]; verdict: "danger" | "warning" | "no_signs" | "invalid" } {
  const url = normalizeUrl(input);
  if (!url || !url.hostname.includes(".") && url.hostname !== "localhost") return { host: null, findings: [{ level: "warning", title: "Not a valid web address", detail: "Enter a full address such as https://example.com." }], verdict: "invalid" };
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  const f: SiteFinding[] = [];
  const reg = registrable(host);
  const isOfficial = Object.values(BRANDS).some((ds) => ds.some((d) => host === d || host.endsWith(`.${d}`)));

  if (url.protocol === "http:") f.push({ level: "warning", title: "Not encrypted (http)", detail: "Never connect a wallet to a site without HTTPS." });
  if (!["http:", "https:"].includes(url.protocol)) f.push({ level: "danger", title: "Unusual link type", detail: `“${url.protocol}” links can run code or open apps. Do not use them to connect a wallet.` });
  if (url.username || url.password) f.push({ level: "danger", title: "Hidden destination", detail: "The address contains “user@”, a trick to disguise the real site." });
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) f.push({ level: "danger", title: "Raw IP address", detail: "Legitimate dApps use domain names, not IP addresses." });
  if (host.split(".").some((l) => l.startsWith("xn--"))) f.push({ level: "danger", title: "Look-alike characters (punycode)", detail: "The domain uses international characters that can imitate a familiar name." });

  if (!isOfficial) {
    const labelText = deconfuse(host.replace(/\.[^.]+$/, "")).replace(/[^a-z0-9]/g, " ");
    for (const [brand, domains] of Object.entries(BRANDS)) {
      const words = labelText.split(/\s+/).filter(Boolean);
      const contains = labelText.replace(/\s/g, "").includes(brand);
      const near = words.some((w) => w.length >= 4 && w !== brand && Math.abs(w.length - brand.length) <= 2 && editDistance(w, brand) <= (brand.length >= 7 ? 2 : 1));
      if (contains || near) {
        f.push({ level: "danger", title: `Imitates ${brand[0].toUpperCase()}${brand.slice(1)}`, detail: `The name resembles ${brand}, but the official site is ${domains[0]}. This is a common phishing pattern.` });
        break;
      }
    }
  }
  const tld = host.split(".").at(-1) ?? "";
  if (RISKY_TLDS.includes(tld)) f.push({ level: "warning", title: `High-abuse domain ending (.${tld})`, detail: "This ending is frequently used by phishing sites. Not proof of fraud on its own." });
  const bait = BAIT.find((b) => `${host}${url.pathname}`.toLowerCase().includes(b));
  if (bait && !isOfficial) f.push({ level: "warning", title: "Bait wording", detail: `“${bait}” is common on scam pages that ask you to connect or “verify” a wallet.` });
  if (host.split(".").length > 4) f.push({ level: "warning", title: "Deeply nested subdomain", detail: `The real site is ${reg}; long subdomains are used to look official.` });
  if (/(seed|phrase|mnemonic|private-?key)/i.test(url.pathname + url.search)) f.push({ level: "danger", title: "Asks for secrets", detail: "No legitimate site needs your recovery phrase or private key." });

  const verdict = f.some((x) => x.level === "danger") ? "danger" : f.length ? "warning" : "no_signs";
  return { host, findings: f, verdict };
}
