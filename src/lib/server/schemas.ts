import { z } from "zod";

/**
 * Syncs PUBLIC wallet metadata (labels, addresses, derivation paths).
 * `.strict()` rejects unknown fields, so a client bug can never smuggle key
 * material (e.g. a "mnemonic" field) into the database.
 */
const Account = z.object({
  chainFamily: z.enum(["evm", "btc"]),
  address: z.string().regex(/^(0x[0-9a-fA-F]{40}|(bc1|tb1)[02-9ac-hj-np-z]{8,87})$/),
  derivationPath: z.string().regex(/^m(\/\d+'?){1,6}$/).nullable(),
  label: z.string().max(40),
  index: z.number().int().min(0),
}).strict();

export const WalletSyncBody = z.object({
  wallets: z.array(z.object({ localId: z.string().regex(/^[0-9a-f]{8,64}$/), label: z.string().max(40), kind: z.enum(["mnemonic", "privateKey"]), accounts: z.array(Account).max(200) }).strict()).max(20),
}).strict();

