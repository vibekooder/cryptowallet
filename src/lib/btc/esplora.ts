/**
 * Esplora REST client (mempool.space / Blockstream compatible).
 * In the browser the base URL is this app's /api/btc/<network> proxy.
 */
export interface EsploraUtxo {
  txid: string;
  vout: number;
  value: number; // sats
  status: { confirmed: boolean; block_height?: number; block_time?: number };
}

export interface EsploraTx {
  txid: string;
  status: { confirmed: boolean; block_height?: number; block_time?: number };
  fee: number;
  vin: { prevout: { scriptpubkey_address?: string; value: number } | null }[];
  vout: { scriptpubkey_address?: string; value: number }[];
}

export interface AddressStats {
  chain_stats: { funded_txo_sum: number; spent_txo_sum: number; tx_count: number };
  mempool_stats: { funded_txo_sum: number; spent_txo_sum: number; tx_count: number };
}

export type FeeEstimates = Record<string, number>; // confirmation target (blocks) -> sat/vB

export class EsploraClient {
  constructor(private base: string, private fetcher: typeof fetch = (...a) => fetch(...a)) {}

  private async get<T>(path: string): Promise<T> {
    const r = await this.fetcher(`${this.base}${path}`, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`Bitcoin API error ${r.status}`);
    return (await r.json()) as T;
  }

  address(addr: string) {
    return this.get<AddressStats>(`/address/${encodeURIComponent(addr)}`);
  }
  utxos(addr: string) {
    return this.get<EsploraUtxo[]>(`/address/${encodeURIComponent(addr)}/utxo`);
  }
  txs(addr: string) {
    return this.get<EsploraTx[]>(`/address/${encodeURIComponent(addr)}/txs`);
  }
  feeEstimates() {
    return this.get<FeeEstimates>(`/fee-estimates`);
  }
  txStatus(txid: string) {
    return this.get<EsploraTx["status"]>(`/tx/${encodeURIComponent(txid)}/status`);
  }
  async broadcast(hex: string): Promise<string> {
    const r = await this.fetcher(`${this.base}/tx`, { method: "POST", body: hex, headers: { "content-type": "text/plain" } });
    const text = await r.text();
    if (!r.ok) throw new Error(`Broadcast rejected: ${text.slice(0, 200)}`);
    return text.trim();
  }
}

export function btcBalanceFromStats(s: AddressStats) {
  const confirmed = s.chain_stats.funded_txo_sum - s.chain_stats.spent_txo_sum;
  const unconfirmed = s.mempool_stats.funded_txo_sum - s.mempool_stats.spent_txo_sum;
  return { confirmed: BigInt(confirmed), unconfirmed: BigInt(unconfirmed), total: BigInt(confirmed + unconfirmed) };
}
