/**
 * Normalises third-party token security data into findings.
 *
 * IMPORTANT: absence of findings never means "safe". The best verdict this
 * module returns is "no_flags" — no known red flags in the data we have.
 */
export type TokenVerdict = "high_risk" | "caution" | "no_flags" | "unknown";

export interface TokenFinding {
  level: "danger" | "warning" | "info";
  title: string;
  detail: string;
}

export interface TokenRiskReport {
  verdict: TokenVerdict;
  findings: TokenFinding[];
  source: string;
  /** e.g. "Listed on a reputable trust list" — informational only. */
  notes: string[];
}

type Flag = "0" | "1" | "" | undefined;
export interface GoPlusTokenSecurity {
  is_honeypot?: Flag;
  honeypot_with_same_creator?: Flag;
  is_blacklisted?: Flag;
  is_whitelisted?: Flag;
  is_proxy?: Flag;
  is_mintable?: Flag;
  owner_change_balance?: Flag;
  hidden_owner?: Flag;
  selfdestruct?: Flag;
  external_call?: Flag;
  can_take_back_ownership?: Flag;
  cannot_sell_all?: Flag;
  cannot_buy?: Flag;
  trading_cooldown?: Flag;
  transfer_pausable?: Flag;
  slippage_modifiable?: Flag;
  personal_slippage_modifiable?: Flag;
  is_anti_whale?: Flag;
  is_open_source?: Flag;
  is_airdrop_scam?: Flag;
  trust_list?: Flag;
  fake_token?: { true_token_address?: string; value?: number } | null;
  buy_tax?: string;
  sell_tax?: string;
  holder_count?: string;
  token_name?: string;
  token_symbol?: string;
}

const yes = (f: Flag) => f === "1";

export function assessGoPlusToken(d: GoPlusTokenSecurity | null | undefined): TokenRiskReport {
  if (!d || Object.keys(d).length === 0) {
    return { verdict: "unknown", findings: [{ level: "info", title: "No security data", detail: "The security data provider has no record of this contract. Treat it as unverified." }], source: "GoPlus Security", notes: [] };
  }
  const f: TokenFinding[] = [];
  const danger = (title: string, detail: string) => f.push({ level: "danger", title, detail });
  const warn = (title: string, detail: string) => f.push({ level: "warning", title, detail });

  if (yes(d.is_honeypot)) danger("Honeypot", "Tokens can be bought but likely cannot be sold.");
  if (yes(d.is_airdrop_scam)) danger("Airdrop scam", "This token is associated with scam airdrops. Do not interact with it or visit links in its name.");
  if (d.fake_token && (d.fake_token.value ?? 1) === 1) danger("Counterfeit token", "This contract imitates another, well-known token.");
  if (yes(d.cannot_sell_all)) danger("Cannot sell all", "Holders cannot sell their full balance.");
  if (yes(d.owner_change_balance)) danger("Owner can change balances", "The contract owner can modify holders' balances.");
  if (yes(d.selfdestruct)) danger("Self-destruct", "The contract can be destroyed, which can make tokens worthless.");
  if (yes(d.hidden_owner)) danger("Hidden owner", "The contract keeps owner-like privileges hidden.");
  if (yes(d.can_take_back_ownership)) warn("Ownership can be reclaimed", "Renounced ownership can be taken back.");
  if (yes(d.honeypot_with_same_creator)) warn("Creator linked to honeypots", "The deployer created honeypot tokens before.");
  if (yes(d.is_blacklisted)) warn("Blacklist function", "The owner can block specific addresses from trading.");
  if (yes(d.transfer_pausable)) warn("Transfers can be paused", "The owner can pause all transfers.");
  if (yes(d.trading_cooldown)) warn("Trading cooldown", "Trades are rate-limited per address.");
  if (yes(d.slippage_modifiable) || yes(d.personal_slippage_modifiable)) warn("Modifiable tax", "The owner can change buy/sell taxes, possibly to 100%.");
  if (yes(d.is_mintable)) warn("Mintable", "New tokens can be created, diluting holders.");
  if (yes(d.is_proxy)) warn("Upgradeable (proxy)", "Contract logic can be replaced by its admin.");
  if (yes(d.external_call)) warn("External calls", "Core functions call other contracts, which adds risk.");
  if (d.is_open_source === "0") warn("Source code not verified", "The contract source is not public, so its behaviour cannot be reviewed.");
  const buy = Number(d.buy_tax);
  const sell = Number(d.sell_tax);
  if (Number.isFinite(sell) && sell >= 0.5) danger("Extreme sell tax", `Sell tax is ${(sell * 100).toFixed(0)}%.`);
  else if ((Number.isFinite(buy) && buy >= 0.1) || (Number.isFinite(sell) && sell >= 0.1)) warn("High trading tax", `Buy tax ${(buy * 100 || 0).toFixed(0)}%, sell tax ${(sell * 100 || 0).toFixed(0)}%.`);

  const notes: string[] = [];
  if (yes(d.trust_list)) notes.push("On the provider's trust list (informational, not a guarantee).");
  if (d.holder_count) notes.push(`${Number(d.holder_count).toLocaleString("en-US")} holders reported.`);
  const verdict: TokenVerdict = f.some((x) => x.level === "danger") ? "high_risk" : f.length ? "caution" : "no_flags";
  return { verdict, findings: f, source: "GoPlus Security", notes };
}

export interface GoPlusAddressSecurity {
  cybercrime?: Flag;
  money_laundering?: Flag;
  phishing_activities?: Flag;
  stealing_attack?: Flag;
  blacklist_doubt?: Flag;
  honeypot_related_address?: Flag;
  sanctioned?: Flag;
  financial_crime?: Flag;
  darkweb_transactions?: Flag;
  fake_token?: Flag;
  malicious_mining_activities?: Flag;
  mixer?: Flag;
}

const ADDRESS_LABELS: [keyof GoPlusAddressSecurity, string][] = [
  ["phishing_activities", "Phishing activity"],
  ["stealing_attack", "Wallet-draining attacks"],
  ["cybercrime", "Cybercrime"],
  ["sanctioned", "Sanctioned address"],
  ["money_laundering", "Money laundering"],
  ["financial_crime", "Financial crime"],
  ["honeypot_related_address", "Linked to honeypot tokens"],
  ["fake_token", "Linked to counterfeit tokens"],
  ["blacklist_doubt", "Suspected blacklisted"],
  ["darkweb_transactions", "Dark-web transactions"],
  ["malicious_mining_activities", "Malicious mining"],
  ["mixer", "Mixer usage"],
];

export function assessGoPlusAddress(d: GoPlusAddressSecurity | null | undefined): { flagged: boolean; labels: string[] } {
  if (!d) return { flagged: false, labels: [] };
  const labels = ADDRESS_LABELS.filter(([k]) => yes(d[k])).map(([, l]) => l);
  return { flagged: labels.length > 0, labels };
}
