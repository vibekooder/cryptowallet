import { erc20Abi, type PublicClient } from "viem";

export async function readTokenMetadata(client: PublicClient, address: `0x${string}`) {
  const [symbol, name, decimals] = await Promise.all([
    client.readContract({ address, abi: erc20Abi, functionName: "symbol" }),
    client.readContract({ address, abi: erc20Abi, functionName: "name" }),
    client.readContract({ address, abi: erc20Abi, functionName: "decimals" }),
  ]);
  if (decimals > 36) throw new Error("Unsupported token decimals");
  return { symbol: String(symbol).slice(0, 16), name: String(name).slice(0, 64), decimals: Number(decimals) };
}
