import { toDataSuffix, fromDataSuffix } from "@celo/attribution-tags";

export const TAG = process.env.ATTRIBUTION_TAG || "celo_ea3016c702c6";
const SUFFIX = toDataSuffix(TAG);

export function withTag(data: `0x${string}`): `0x${string}` {
  return data === "0x" ? (SUFFIX as `0x${string}`) : (`${data}${SUFFIX.slice(2)}` as `0x${string}`);
}

export function readTag(data: `0x${string}`) {
  try { return fromDataSuffix(data); } catch { return null; }
}
