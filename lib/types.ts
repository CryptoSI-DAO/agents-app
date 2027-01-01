export type AgentStatus = "Active" | "Paused" | "Revoked";

export type PermissionKey = "everything" | "daos" | "defi" | "trading" | "flush";

export interface AgentBalances {
  crdd: number;
  eth: number;
  usdc: number;
}

export interface AgentWallet {
  name: string;
  address: string; // 42-char 0x, shown in full everywhere
  runtime: string; // Hermes | OpenClaw | Muse | Claude Duets | Custom
  chain: string; // primary network label
  chains?: string[]; // allowed networks (multi-select, all default-on)
  status: AgentStatus;
  permissions: Record<PermissionKey, boolean>;
  dailyCap: number; // CRDD per day
  sessionExpiresAt: number; // unix ms
  /** Module-reported Everything mode: caps/expiry display as unlimited (chain is truth). */
  onchainUnlimited?: boolean;
  createdAt: number;
  actions: AgentAction[];
  balances?: AgentBalances;
  flushAddress?: string;
}

export interface AgentAction {
  ts: number;
  label: string;
  amount?: string;
  status: "Confirmed" | "Pending";
}

export const SESSION_DAYS = 90;
export const RENEWAL_DAY = 83;
export const TREASURY_ADDRESS = "0x3D8f12E0a4C7b6F91D2e80A5c3B4F7E9120A8C61";
export const CRDD_PER_WALLET_RECORD = 10;

export const RUNTIMES = [
  {
    id: "hermes",
    name: "Hermes",
    desc: "Autonomous open-source agent with persistent memory and reusable skills.",
    logo: "/runtimes/hermes-logo-black.png", // ink artwork (light mode)
    logoDark: "/runtimes/hermes-logo.png", // white artwork (dark mode)
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    desc: "Self-hosted agent runtime that works across your chat channels and tools.",
    logo: "/runtimes/openclaw-mascot.svg",
    logoDark: "/runtimes/openclaw-mascot.svg",
  },
  {
    id: "muse",
    name: "Muse",
    desc: "Personal AI agent built for long-running background tasks and web workflows.",
    logo: "/runtimes/muse-icon.svg",
    logoDark: "/runtimes/muse-icon.svg",
  },
  {
    id: "duets",
    name: "Claude Duets",
    desc: "Collaborative Claude agent pairs built for coordinated research and execution.",
    logo: "/runtimes/claude-duets.png",
    logoDark: "/runtimes/claude-duets.png",
  },
] as const;

export const CHAINS = [
  "Ethereum",
  "Base",
  "Arbitrum",
  "Optimism",
  "Polygon",
  "Scroll",
  "BNB",
  "Tron",
] as const;

// Testnet onboarding (the only live mode): Ethereum Sepolia ONLY — the chain
// where TestCrdd, FeeRouter and AgentRegistry are deployed (Carl: no multiple
// sepolias). Mainnet list above is for the COMING-SOON mainnet mode.
export const CHAINS_TESTNET = [
  "Sepolia",
] as const;
