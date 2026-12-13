// Pure reading of a token mint's on-chain settings (as returned by Solana's
// jsonParsed encoding), including the Token-2022 extensions that decide whether
// a token can be sold at all. No network here, so it can be unit-tested.

export interface MintFlags {
  /** Someone can still freeze this token in a holder's wallet. */
  freezable: boolean;
  /** Someone can still create more of this token. */
  mintable: boolean;
  decimals: number | null;
  /** Token-2022 transfer fee in basis points (100 = 1%). 0 when there is none. */
  transferFeeBps: number;
  /** The most one transfer can be charged, in whole tokens. Null when unknown or not applicable. */
  transferFeeMaxUi: number | null;
  /** Token-2022: can never be moved to another wallet. */
  nonTransferable: boolean;
  /** Token-2022: all transfers are paused right now. */
  paused: boolean;
  /** Token-2022: transfers can be paused. */
  pausable: boolean;
  /** Token-2022: someone chosen by the issuer can move or burn the token in any wallet. */
  permanentDelegate: boolean;
  /** Token-2022: every transfer runs a program chosen by the issuer. */
  transferHook: boolean;
}

export const NO_FLAGS: MintFlags = {
  freezable: false,
  mintable: false,
  decimals: null,
  transferFeeBps: 0,
  transferFeeMaxUi: null,
  nonTransferable: false,
  paused: false,
  pausable: false,
  permanentDelegate: false,
  transferHook: false,
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : null;
};

/** `info` is `data.parsed.info` of a mint account. Anything unexpected reads as "no special settings". */
export function parseMintInfo(info: unknown): MintFlags {
  if (!isObj(info)) return { ...NO_FLAGS };
  const decimals = typeof info.decimals === "number" && Number.isInteger(info.decimals) && info.decimals >= 0 ? info.decimals : null;
  const out: MintFlags = { ...NO_FLAGS, freezable: Boolean(info.freezeAuthority), mintable: Boolean(info.mintAuthority), decimals };
  const extensions = Array.isArray(info.extensions) ? info.extensions : [];
  for (const e of extensions) {
    if (!isObj(e)) continue;
    const state = isObj(e.state) ? e.state : {};
    switch (e.extension) {
      case "transferFeeConfig": {
        // Two schedules exist while a fee change is pending. Take the higher one:
        // it is the cautious reading, and the exact one whenever they agree.
        for (const fee of [state.newerTransferFee, state.olderTransferFee]) {
          if (!isObj(fee)) continue;
          const bps = num(fee.transferFeeBasisPoints);
          if (bps === null || bps <= out.transferFeeBps) continue;
          out.transferFeeBps = Math.min(bps, 10_000);
          const max = num(fee.maximumFee);
          out.transferFeeMaxUi = max !== null && decimals !== null ? max / 10 ** decimals : null;
        }
        break;
      }
      case "nonTransferable":
        out.nonTransferable = true;
        break;
      case "permanentDelegate":
        out.permanentDelegate = Boolean(state.delegate);
        break;
      case "transferHook":
        out.transferHook = Boolean(state.programId);
        break;
      case "pausableConfig":
        out.pausable = Boolean(state.authority);
        out.paused = state.paused === true;
        break;
    }
  }
  return out;
}

/** Share (0 to 1) of a transfer of `uiAmount` tokens that the token's own fee takes. */
export function transferFeeShare(flags: MintFlags, uiAmount: number): number {
  if (flags.transferFeeBps <= 0 || !Number.isFinite(uiAmount) || uiAmount <= 0) return 0;
  const byRate = flags.transferFeeBps / 10_000;
  if (flags.transferFeeMaxUi === null) return byRate;
  return Math.min(byRate, flags.transferFeeMaxUi / uiAmount);
}
