// End-to-end smoke test in a real browser against a running app + local Anvil.
// Usage: APP_URL=http://localhost:3000 CHROME=/usr/bin/google-chrome node e2e/wallet-flow.mjs
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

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
