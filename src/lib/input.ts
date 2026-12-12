// Pure helper for what people paste into the address box. No network and no imports here,
// so it can be unit-tested: the caller passes in the address check.

export type AddressInput = { ok: true; address: string } | { ok: false; message: string };

const NOT_BASE58 = /[^1-9A-HJ-NP-Za-km-z]+/;

export const NOT_AN_ADDRESS =
  "That doesn't look like a Solana wallet address. It is 32 to 44 letters and numbers; in a wallet app, copy it from Receive.";

/**
 * Turn pasted text into a wallet address, or a plain reason why not.
 * People paste explorer links ("https://solscan.io/account/..."), "solana:..." payment links and
 * addresses with quotes or spaces around them, so the address is picked out of the text.
 * A link to a transaction, an Ethereum address or a .sol name gets its own explanation.
 */
export function readAddressInput(text: string, isAddress: (s: string) => boolean): AddressInput {
  const t = text.trim();
  if (isAddress(t)) return { ok: true, address: t };
  if (t === "") return { ok: false, message: "Paste a Solana wallet address first. In a wallet app, yours is under Receive." };

  const parts = t.split(NOT_BASE58);
  const found = [...new Set(parts.filter((part) => isAddress(part)))];
  if (found.length === 1) return { ok: true, address: found[0] };
  if (found.length > 1) return { ok: false, message: "That text holds more than one Solana address. Paste only the wallet's own address." };

  if (/^0x[0-9a-fA-F]{40}$/.test(t)) {
    return { ok: false, message: "That looks like an Ethereum address (it starts with 0x). Only Solana wallets can be checked here." };
  }
  if (/\.sol$/i.test(t)) {
    return { ok: false, message: "That looks like a .sol name. Paste the wallet address itself: in a wallet app, it is under Receive." };
  }
  // A transaction ID is 64 bytes, which is 86 to 88 of the same letters and numbers.
  if (parts.some((part) => part.length >= 80 && part.length <= 90)) {
    return {
      ok: false,
      message: "That looks like a transaction ID, not a wallet address. A wallet address is shorter: 32 to 44 letters and numbers.",
    };
  }
  return { ok: false, message: NOT_AN_ADDRESS };
}
