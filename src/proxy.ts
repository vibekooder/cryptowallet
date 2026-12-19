import { NextResponse, type NextRequest } from "next/server";

/**
 * Per-request nonce-based Content Security Policy.
 * - Scripts: only this origin + scripts carrying the per-request nonce ('strict-dynamic').
 * - connect-src: this origin (all RPC/market/indexer traffic is proxied) + WalletConnect relay.
 * - No framing of the wallet (clickjacking protection), no plugins, no base-uri hijacking.
 */
const WC_CONNECT = [
  "wss://relay.walletconnect.org",
  "wss://relay.walletconnect.com",
  "https://verify.walletconnect.org",
  "https://verify.walletconnect.com",
  "https://pulse.walletconnect.org",
  "https://rpc.walletconnect.org",
  "https://api.web3modal.org",
];

export function buildCsp(nonce: string, isDev: boolean, https = !isDev) {
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // React SSR emits style attributes; inline styles cannot execute script.
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: https:`,
    `font-src 'self' data:`,
    `connect-src 'self' ${WC_CONNECT.join(" ")}${isDev ? " ws:" : ""}`,
    `frame-src https://verify.walletconnect.org https://verify.walletconnect.com`,
    `worker-src 'self' blob:`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
    https ? "upgrade-insecure-requests" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isHttps = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const csp = buildCsp(nonce, process.env.NODE_ENV === "development", isHttps);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|icon.svg).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
