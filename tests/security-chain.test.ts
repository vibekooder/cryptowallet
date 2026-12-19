import { beforeAll, describe, expect, it } from "vitest";
import { encodeFunctionData, erc20Abi, maxUint256, parseUnits } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { LOCAL_NETWORK } from "@/lib/chains/registry";
import { broadcast, prepareCall, signPrepared } from "@/lib/evm/send";
import { evmHistory } from "@/lib/server/history";
import { generateAlerts } from "@/lib/security/alerts";
import { approvalCandidates, readApprovalStates, revokeCall } from "@/lib/security/approval-scan";
import { resetEnvCache } from "@/lib/server/env";
import { anvilUp, deployToken, fund, publicClient } from "./helpers/chain";

/**
 * End-to-end on a real local EVM chain: the account grants an unlimited
 * approval, the Security center pipeline finds it in history, reads the live
 * allowance, raises an alert, and a locally signed revoke sets it to zero.
 */
let up = false;
beforeAll(async () => {
  up = await anvilUp();
});

describe("approval monitoring and revoke (Anvil)", () => {
  it("detects an unlimited approval and revokes it with a locally signed transaction", async (ctx) => {
    if (!up) ctx.skip();
    process.env.LOCAL_RPC_URL = `http://127.0.0.1:${process.env.ANVIL_PORT ?? "8545"}`;
    process.env.NEXT_PUBLIC_ENABLE_LOCAL_CHAIN = "true";
    resetEnvCache();
    const owner = privateKeyToAccount(generatePrivateKey());
    const spenderEoa = privateKeyToAccount(generatePrivateKey()).address;
    await fund(owner.address, "1");
    const token = await deployToken(owner.address, parseUnits("1000", 6));

    // 1. Owner grants an unlimited approval (signed locally, like the swap flow would).
    const approveData = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spenderEoa, maxUint256] });
    const p1 = await prepareCall(publicClient, { from: owner.address, to: token, data: approveData });
    const h1 = await broadcast(publicClient, await signPrepared(owner, p1));
    await publicClient.waitForTransactionReceipt({ hash: h1 });

    // 2. History (local block scan) marks it as an approval.
    const hist = await evmHistory(LOCAL_NETWORK.chainId, owner.address);
    const item = hist.items.find((i) => i.hash === h1);
    expect(item).toMatchObject({ type: "approve", approval: { kind: "erc20" } });

    // 3. Live on-chain state: unlimited, spender is not a contract.
    const cands = approvalCandidates(hist.items);
    const states = await readApprovalStates(publicClient, LOCAL_NETWORK, owner.address, cands, []);
    expect(states).toHaveLength(1);
    expect(states[0]).toMatchObject({ unlimited: true, spenderIsContract: false, tokenSymbol: expect.any(String), decimals: 6 });

    // 4. Alerts: approval to a personal address is high risk.
    const alerts = generateAlerts({ items: hist.items, owners: [owner.address], knownTokens: new Set([token.toLowerCase()]), approvals: states });
    expect(alerts.some((a) => a.category === "approval" && a.level === "danger")).toBe(true);

    // 5. Revoke: approve(spender, 0), signed locally.
    const call = revokeCall(states[0]);
    const p2 = await prepareCall(publicClient, { from: owner.address, ...call });
    const h2 = await broadcast(publicClient, await signPrepared(owner, p2));
    expect((await publicClient.waitForTransactionReceipt({ hash: h2 })).status).toBe("success");
    const after = await readApprovalStates(publicClient, LOCAL_NETWORK, owner.address, cands, []);
    expect(after[0].allowance).toBe(0n);
    expect(generateAlerts({ items: [], owners: [owner.address], knownTokens: new Set(), approvals: after }).filter((a) => a.category === "approval")).toHaveLength(0);
  });
});
