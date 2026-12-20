// Agent public-key handling — shared by /new/skills and /new/pay.
// A secp256k1 uncompressed public key is 65 bytes: 0x04 prefix + X (32) + Y (32).
// viem canonical form: "0x" + 130 hex chars (132 with 0x). Agents commonly paste
// the bare 128-hex X‖Y form — accept both, normalize to viem canonical.
import { publicKeyToAddress } from "viem/utils";

export function normalizeAgentPubkey(raw: string): `0x${string}` | null {
  const s = raw.trim().toLowerCase().replace(/^0x/, "");
  if (/^[0-9a-f]{130}$/.test(s) && s.startsWith("04")) return `0x${s}`;
  if (/^[0-9a-f]{128}$/.test(s)) return `0x04${s}`;
  return null;
}

/** The agent's ACCOUNT ADDRESS derived from its public key (keccak256 of
 *  X‖Y, last 20 bytes). The pubkey itself is NOT an address — the Safe owner
 *  slot and the registry take this derived address. */
export function agentAddressFromPubkey(raw: string): `0x${string}` | null {
  const k = normalizeAgentPubkey(raw);
  if (!k) return null;
  try {
    return publicKeyToAddress(k);
  } catch {
    return null;
  }
}
