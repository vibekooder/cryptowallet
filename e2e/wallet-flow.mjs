// End-to-end smoke test in a real browser against a running app + local Anvil.
// Usage: APP_URL=http://localhost:3000 CHROME=/usr/bin/google-chrome node e2e/wallet-flow.mjs
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, http, maxUint256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { anvil } from "viem/chains";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS ?? "e2e/screenshots";
mkdirSync(SHOTS, { recursive: true });
const PHRASE = "test test test test test test test test test test test junk"; // Anvil dev phrase, test-only
const PW = "Tangerine-Orbit-42!";
const RECIPIENT = "0x90F79bf6EB2c4f870365E785982E1f101E93b906"; // Anvil account #3

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: process.env.SCHEME ?? "light" });
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(e.message));
const shot = (n) => page.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: false });
// Client-side navigation keeps the vault unlocked (a full reload intentionally locks it).
const nav = async (path) => {
  await page.evaluate((p) => window.next.router.push(p), path);
  await page.waitForURL(new RegExp(path.replace(/[/?]/g, "\\$&") + "$"));
};
const step = async (name, fn) => {
  process.stdout.write(`• ${name} … `);
  try {
    await fn();
  } catch (e) {
    await shot(`FAIL-${name.replace(/\W+/g, "-")}`);
    console.log("\nconsole errors:", errors.slice(-5));
    throw e;
  }
  console.log("ok");
};

await step("landing page renders", async () => {
  await page.goto(APP);
  await page.getByRole("heading", { name: /calm, precise home/i }).waitFor();
  await shot("01-landing");
});

await step("create wallet: password, phrase, verification", async () => {
  await page.goto(`${APP}/onboarding/create`);
  await page.getByLabel("Password", { exact: true }).fill(PW);
  await page.getByLabel("Confirm password").fill(PW);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Reveal recovery phrase/ }).click();
  const words = await page.locator("ol li span:last-child").allInnerTexts();
  if (words.length !== 12) throw new Error(`expected 12 words, got ${words.length}`);
  await shot("02-phrase");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Continue to verification/ }).click();
  await page.getByText(/^Word #\d+$/).first().waitFor();
  const labels = await page.getByText(/^Word #\d+$/).allInnerTexts();
  for (const l of labels) {
    const idx = Number(l.replace("Word #", "")) - 1;
    await page.getByText(l, { exact: true }).locator("..").getByRole("button", { name: words[idx], exact: true }).click();
  }
  await shot("03-verify");
  await page.getByRole("button", { name: "Verify" }).click();
  await page.waitForURL(/\/dashboard/);
  await page.getByText("Total balance").waitFor();
});

await step("lock and unlock", async () => {
  await page.getByRole("button", { name: "Switch account" }).click();
  await page.getByRole("menuitem", { name: /Lock wallet/ }).click();
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  await page.getByLabel("Password").fill("wrong-password-123");
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.getByText("Incorrect password").waitFor();
  await page.getByLabel("Password").fill(PW);
  await page.getByRole("button", { name: "Unlock" }).click();
  await page.getByText("Total balance").waitFor();
});

await step("import the dev phrase as a second wallet", async () => {
  await nav("/onboarding/import");
  await page.getByLabel(/Recovery phrase \(12/).fill(PHRASE);
  await page.getByLabel(/Wallet name/).fill("Dev wallet");
  await page.getByRole("button", { name: "Add wallet" }).click();
  await page.waitForURL(/\/dashboard/);
  // select the imported account
  await page.getByRole("button", { name: "Switch account" }).click();
  await page.getByRole("menuitem", { name: /Account 1.*0xf39F/ }).click();
});

await step("dashboard shows the live Anvil balance", async () => {
  await page.getByText(/^[\d,]+(\.\d+)? ETH$/).first().waitFor({ timeout: 20_000 });
  await shot("04-dashboard");
});

await step("receive shows address + QR", async () => {
  await nav("/receive");
  await page.getByRole("radio", { name: /Anvil/ }).click();
  await page.getByTestId("receive-address").filter({ hasText: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" }).waitFor();
  await page.getByRole("img", { name: /QR code/ }).waitFor();
  await shot("05-receive");
});

await step("send: validation errors", async () => {
  await nav("/send");
  await page.getByRole("radio", { name: /Anvil/ }).click();
  await page.getByLabel(/Recipient/).fill("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
  await page.getByText(/looks like a Bitcoin address/).waitFor();
  await page.getByLabel(/Recipient/).fill(RECIPIENT);
  await page.getByLabel("Amount", { exact: true }).fill("20000");
  await page.getByText(/Exceeds your balance/).waitFor();
});

await step("send: review, sign locally, broadcast, confirm", async () => {
  await page.getByLabel("Amount", { exact: true }).fill("1.5");
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByTestId("review").waitFor();
  await shot("06-review");
  await page.getByTestId("confirm-send").click();
  const hash = await page.getByTestId("tx-hash").innerText();
  if (!/^0x[0-9a-f]{64}$/.test(hash)) throw new Error("bad hash " + hash);
  await shot("07-sent");
});

await step("activity shows the confirmed transaction", async () => {
  await nav("/activity");
  await page.getByText(/−1\.5 ETH/).first().waitFor({ timeout: 30_000 });
  await shot("08-activity");
});

for (const [path, text] of [["/portfolio", "Allocation"], ["/networks", "Testnet mode"], ["/wallets", "Dev wallet"], ["/security", "Backups"], ["/settings", "Server integrations"], ["/connect", "Connect to dApps"], ["/swap", "Swaps are unavailable in testnet mode"]]) {
  await step(`page ${path}`, async () => {
    await nav(path);
    await page.getByText(text).first().waitFor();
    await shot(`09${path.replace("/", "-")}`);
  });
}

// ───────────── Wallet intelligence features ─────────────
const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8545";
// Anvil dev account #0 = account 0 of the imported dev phrase (test-only key, no real value).
const DEV = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const pub = createPublicClient({ chain: anvil, transport: http(RPC) });
const wal = createWalletClient({ chain: anvil, transport: http(RPC), account: DEV });
const SPENDER = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65"; // Anvil account #4 (a personal address)

await step("security center: finds an unlimited approval and revokes it", async () => {
  const solc = createRequire(import.meta.url)("solc");
  const src = readFileSync(new URL("../tests/fixtures/TestToken.sol", import.meta.url), "utf8");
  const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { "T.sol": { content: src } }, settings: { evmVersion: "paris", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } } })));
  const c = out.contracts["T.sol"].TestToken;
  const dh = await wal.deployContract({ abi: c.abi, bytecode: `0x${c.evm.bytecode.object}`, args: [DEV.address, 1_000_000_000n] });
  const token = (await pub.waitForTransactionReceipt({ hash: dh })).contractAddress;
  const ah = await wal.sendTransaction({ to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [SPENDER, maxUint256] }) });
  await pub.waitForTransactionReceipt({ hash: ah });
  await nav("/security-center");
  await page.getByText("Personal address").first().waitFor({ timeout: 30_000 });
  await page.getByText(/approval to a personal address/i).first().waitFor();
  await shot("11-security-center");
  await page.getByRole("button", { name: "Revoke" }).first().click();
  await page.getByText("approve(spender, 0)").waitFor();
  await page.getByRole("button", { name: "Confirm and sign" }).click();
  await page.getByText("Revoke submitted").waitFor({ timeout: 30_000 });
  for (let i = 0; i < 30; i++) {
    const left = await pub.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [DEV.address, SPENDER] });
    if (left === 0n) break;
    if (i === 29) throw new Error("allowance not revoked on-chain");
    await new Promise((r) => setTimeout(r, 500));
  }
  await page.getByText("No active approvals found").waitFor({ timeout: 30_000 });
});

await step("security center: phishing check", async () => {
  await page.getByLabel("Website address").fill("https://metamask-wallet-verify.xyz");
  await page.getByRole("button", { name: "Check", exact: true }).click();
  await page.getByText("Imitates Metamask").waitFor({ timeout: 20_000 });
  await shot("12-phishing-check");
});

await step("wallet tracking: add a public address and see its live balance", async () => {
  await nav("/tracking");
  await page.getByRole("button", { name: /Track a wallet/ }).click();
  await page.getByLabel(/^Address/).fill("this is not an address");
  await page.getByText(/Not a recognised EVM or Bitcoin address/).waitFor();
  await page.getByLabel(/^Address/).fill(RECIPIENT);
  await page.getByLabel(/Label/).fill("Recipient");
  await page.getByRole("button", { name: "Start tracking" }).click();
  await page.getByText("Recipient").first().click();
  await page.getByText("Watch-only").waitFor();
  await page.getByText(/ETH/).first().waitFor({ timeout: 30_000 });
  await shot("13-tracked-wallet");
});

if (process.env.LIVE_MARKET === "1") {
  await step("discover: live market data, token details, watchlist", async () => {
    await nav("/discover");
    await page.getByRole("tab", { name: "Popular" }).click();
    await page.getByText("Bitcoin").first().waitFor({ timeout: 30_000 });
    await shot("14-discover");
    await page.getByRole("button", { name: "Add Ethereum to watchlist" }).first().click();
    await page.getByText("Ethereum").first().click();
    await page.getByText("Contracts and security").waitFor({ timeout: 30_000 });
    await shot("15-token-details");
    await nav("/watchlist");
    await page.getByText("Ethereum").first().waitFor({ timeout: 30_000 });
    await shot("16-watchlist");
  });
}

for (const [path, text] of [["/premium", "Pro"], ["/help", "Frequently asked questions"]]) {
  await step(`page ${path}`, async () => {
    await nav(path);
    await page.getByText(text).first().waitFor();
    await shot(`17${path.replace("/", "-")}`);
  });
}

await step("plan gating on portfolio", async () => {
  await nav("/portfolio");
  if (process.env.EXPECT_PLAN === "advanced") await page.getByText("Risk monitoring").first().waitFor({ timeout: 30_000 });
  else await page.getByRole("link", { name: "See plans" }).first().waitFor();
  await shot("18-portfolio-gating");
});

await step("legal pages render", async () => {
  await page.goto(`${APP}/legal/privacy`);
  await page.getByRole("heading", { name: "Privacy Policy" }).waitFor();
  await page.getByText(/DRAFT for legal review/).first().waitFor();
  await shot("19-legal");
  await page.goto(`${APP}/legal/does-not-exist`);
  await page.getByText(/404|could not be found/i).first().waitFor();
  // Leaving the app reloaded it, which locks the vault: unlock again.
  await page.goto(`${APP}/dashboard`);
  await page.getByLabel("Password").fill(PW);
  await page.getByRole("button", { name: /Unlock/ }).click();
  await page.getByText("Total balance").waitFor();
});

await step("mobile layout", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await nav("/dashboard");
  await page.getByText("Total balance").waitFor();
  await shot("10-mobile-dashboard");
});

const cspErrors = errors.filter((e) => /Content Security Policy|Refused to/i.test(e));
console.log(`console errors: ${errors.length} (CSP violations: ${cspErrors.length})`);
if (process.env.VERBOSE) console.log([...new Set(errors)].join("\n"));
if (cspErrors.length) console.log(cspErrors.slice(0, 5).join("\n"));
await browser.close();
