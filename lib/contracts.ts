// Onchain service layer — connects the UI to agents-contracts.
// MODE: "demo" (default, localStorage) | "onchain" (viem against deployed contracts).
// Set NEXT_PUBLIC_AGENTS_MODE=onchain + the four addresses to go live.
// The UI shape is identical in both modes; only this file touches chain state.

import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseEther,
  encodeFunctionData,
  parseAbiItem,
  getAddress,
  type Address,
  type Chain,
} from "viem";
import { FEE_ROUTER_ABI, AGENT_REGISTRY_ABI, AGENT_SESSION_MODULE_ABI, ERC20_ABI } from "./abis";

export type ContractsConfig = {
  chainId: number;
  chainName: string;
  rpcUrl: string;
  feeRouter: Address;
  registry: Address;
  // per-agent module + safe are discovered from the registry
};

// NEXT_PUBLIC_* inlining: Next.js replaces LITERAL `process.env.NEXT_PUBLIC_X`
// expressions at build time. A dynamic `process.env[k]` lookup is NOT inlined,
// so the browser bundle always saw undefined → the app silently ran demo mode
// in production even though the build env had onchain values (root cause of
// the "pay never asked for a signature" bug, fixed 2026-12-27). Keep lookups
// literal.
const env = {
  NEXT_PUBLIC_AGENTS_MODE: process.env.NEXT_PUBLIC_AGENTS_MODE,
  NEXT_PUBLIC_CHAIN_ID: process.env.NEXT_PUBLIC_CHAIN_ID,
  NEXT_PUBLIC_CHAIN_NAME: process.env.NEXT_PUBLIC_CHAIN_NAME,
  NEXT_PUBLIC_RPC_URL: process.env.NEXT_PUBLIC_RPC_URL,
  NEXT_PUBLIC_FEE_ROUTER: process.env.NEXT_PUBLIC_FEE_ROUTER,
  NEXT_PUBLIC_REGISTRY: process.env.NEXT_PUBLIC_REGISTRY,
  NEXT_PUBLIC_SWAP_ROUTER: process.env.NEXT_PUBLIC_SWAP_ROUTER,
  NEXT_PUBLIC_SAFE_SINGLETON: process.env.NEXT_PUBLIC_SAFE_SINGLETON,
  NEXT_PUBLIC_SAFE_FACTORY: process.env.NEXT_PUBLIC_SAFE_FACTORY,
} as Record<string, string | undefined>;

export const MODE: "demo" | "onchain" =
  env.NEXT_PUBLIC_AGENTS_MODE === "onchain" ? "onchain" : "demo";

export const CONTRACTS: ContractsConfig | null =
  MODE === "onchain" &&
  env.NEXT_PUBLIC_CHAIN_ID &&
  env.NEXT_PUBLIC_FEE_ROUTER &&
  env.NEXT_PUBLIC_REGISTRY
    ? {
        chainId: Number(env.NEXT_PUBLIC_CHAIN_ID),
        chainName: env.NEXT_PUBLIC_CHAIN_NAME ?? "Ethereum",
        rpcUrl: env.NEXT_PUBLIC_RPC_URL ?? "https://eth.llamarpc.com",
        feeRouter: env.NEXT_PUBLIC_FEE_ROUTER as Address,
        registry: env.NEXT_PUBLIC_REGISTRY as Address,
      }
    : null;

// Anvil #1 as the default AMM router target for payInETH in dev;
// production: real Uniswap V3 router + TWAP-checked rate.
// NOTE (2026-12-20): payInETH is dev-only — the shipped testnet path is
// payInCRDD (guardian holds CRDD, approve + pay, no router involved).
export const SWAP_ROUTER = (env.NEXT_PUBLIC_SWAP_ROUTER ?? "0x70997970C51812dc3A010C7d01b50e0d17dc79C8") as Address;

export const ETH_FEE_WEI = parseEther("0.01"); // demo default; real quote comes from feeCrddAmount

function publicClient() {
  if (!CONTRACTS) throw new Error("onchain mode not configured");
  return createPublicClient({ transport: http(CONTRACTS.rpcUrl) });
}

function walletClient() {
  const eth = (window as unknown as { ethereum?: unknown }).ethereum;
  if (!eth) throw new Error("No injected wallet — install MetaMask/Rabby");
  if (!CONTRACTS) throw new Error("onchain mode not configured");
  const chain: Chain = {
    id: CONTRACTS.chainId,
    name: CONTRACTS.chainName,
    nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [CONTRACTS.rpcUrl] } },
  };
  return createWalletClient({ chain, transport: custom(eth as never) });
}

function moduleFor(module: Address) {
  return { address: module, abi: AGENT_SESSION_MODULE_ABI } as const;
}

// ----------------------------------------------------------------- views
export async function onchainIsPaid(safe: Address): Promise<boolean> {
  return (await publicClient().readContract({
    address: CONTRACTS!.feeRouter,
    abi: FEE_ROUTER_ABI,
    functionName: "isPaid",
    args: [safe],
  })) as boolean;
}

export async function onchainFeeCrdd(): Promise<bigint> {
  return (await publicClient().readContract({
    address: CONTRACTS!.feeRouter,
    abi: FEE_ROUTER_ABI,
    functionName: "feeCrddAmount",
  })) as bigint;
}

export async function onchainCrddToken(): Promise<Address> {
  return (await publicClient().readContract({
    address: CONTRACTS!.feeRouter,
    abi: FEE_ROUTER_ABI,
    functionName: "crdd",
  })) as Address;
}

export async function onchainCrddBalance(owner: Address): Promise<bigint> {
  const crdd = await onchainCrddToken();
  return (await publicClient().readContract({
    address: crdd,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [owner],
  })) as bigint;
}

/** Native ETH held by an address (the agent Safe). */
export async function onchainEthBalance(owner: Address): Promise<bigint> {
  return await publicClient().getBalance({ address: owner });
}

export type TokenHolding = { address: Address; symbol: string; decimals: number; balance: bigint };

const TRANSFER_EVENT = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 value)"
);

// Secondary free RPC with small-but-real getLogs allowances. The primary
// (publicnode) bans address-less log scans; dRPC allows them in 100-block chunks.
const FALLBACK_RPC = "https://sepolia.drpc.org";

async function scanTransferTargets(
  client: ReturnType<typeof publicClient>,
  owner: Address,
  from: bigint,
  head: bigint,
  chunkSize: bigint
): Promise<Set<string>> {
  const addrs = new Set<string>();
  let cursor = from;
  while (cursor <= head) {
    const end = cursor + chunkSize - 1n > head ? head : cursor + chunkSize - 1n;
    const logs = await client.getLogs({
      event: TRANSFER_EVENT,
      args: { to: owner },
      fromBlock: cursor,
      toBlock: end,
    });
    for (const l of logs) addrs.add(l.address);
    if (end === head) break;
    cursor = end + 1n;
    if (addrs.size > 60) break; // discovery safety cap
  }
  return addrs;
}

/** All ERC-20s a Safe has EVER received (from Transfer logs), with live balances.
 *  True discovery — no hardcoded token list. Scans the Safe's actual lifetime:
 *  birth block found by binary-searching its on-chain onboardedAt timestamp,
 *  chunked into 50k-block windows (public RPC range cap). */
export async function onchainTokenHoldings(owner: Address): Promise<TokenHolding[]> {
  const client = publicClient();
  if (!CONTRACTS) return [];
  const head = await client.getBlockNumber();
  // Default window: last 50k blocks. Upgraded to the Safe's full lifetime below.
  let from = head > 50_000n ? head - 50_000n : 0n;
  try {
    const oa = await onchainGetAgent(owner);
    const born = Number(oa.onboardedAt);
    if (born > 0) {
      // binary search: first block with timestamp >= born
      let lo = 0n;
      let hi = head;
      while (lo < hi) {
        const mid = (lo + hi) / 2n;
        const ts = (await client.getBlock({ blockNumber: mid })).timestamp;
        if (ts < BigInt(born)) lo = mid + 1n;
        else hi = mid;
      }
      from = lo;
    }
  } catch {
    /* roster miss or demo mode — keep the default window */
  }

  const addrs =
    (await scanTransferTargets(client, owner, from, head, 49_999n).catch(() => null)) ??
    (await (async () => {
      // Primary RPC refuses address-less scans → dRPC in 100-block chunks.
      const fb = createPublicClient({
        chain: client.chain,
        transport: http(FALLBACK_RPC),
      });
      return await scanTransferTargets(fb, owner, from, head, 100n);
    })());

  const out: TokenHolding[] = [];
  await Promise.all(
    [...addrs].slice(0, 30).map(async (raw) => {
      try {
        const token = getAddress(raw);
        const [balance, symbol, decimals] = (await Promise.all([
          client.readContract({ address: token, abi: ERC20_ABI, functionName: "balanceOf", args: [owner] }),
          client.readContract({ address: token, abi: ERC20_ABI, functionName: "symbol" }).catch(() => null),
          client.readContract({ address: token, abi: ERC20_ABI, functionName: "decimals" }).catch(() => 18),
        ])) as [bigint, string | null, number];
        if (balance > 0n) {
          out.push({
            address: token,
            symbol: symbol ?? `${token.slice(0, 6)}…${token.slice(-4)}`,
            decimals,
            balance,
          });
        }
      } catch {
        /* non-standard token — skip */
      }
    })
  );
  return out.sort((a, b) => (a.balance > b.balance ? -1 : 1));
}

export type OnchainAgent = {
  name: string;
  agentKey: Address;
  guardian: Address;
  module: Address;
  status: 0 | 1 | 2 | 3; // None | Probation | Active | Revoked
  onboardedAt: bigint;
};

/** All agents registered on-chain right now (live registry roster). */
export async function onchainRoster(): Promise<(OnchainAgent & { safe: Address })[]> {
  const reg = CONTRACTS!.registry;
  const roster: Address[] = (await publicClient().readContract({
    address: reg,
    abi: AGENT_REGISTRY_ABI,
    functionName: "roster",
  })) as Address[];
  const out: (OnchainAgent & { safe: Address })[] = [];
  for (const safe of roster) {
    try {
      const a = await onchainGetAgent(safe);
      out.push({ ...a, safe });
    } catch {
      /* skip unreadable entries rather than failing the whole roster */
    }
  }
  return out;
}

/** True when the module runs in Everything mode (allow-lists skipped). */
export async function onchainUnrestricted(module: Address): Promise<boolean> {
  return (await publicClient().readContract({
    address: module,
    abi: AGENT_SESSION_MODULE_ABI,
    functionName: "unrestricted",
  })) as boolean;
}

export async function onchainGetAgent(safe: Address): Promise<OnchainAgent> {
  // Solidity named struct return → viem wraps it as { agent: {...} }
  const r = (await publicClient().readContract({
    address: CONTRACTS!.registry,
    abi: AGENT_REGISTRY_ABI,
    functionName: "getAgent",
    args: [safe],
  })) as unknown as { agent: OnchainAgent } | OnchainAgent;
  return (r as { agent?: OnchainAgent }).agent ?? (r as OnchainAgent);
}

export async function onchainSession(module: Address) {
  // viem decodes multi-output views as a plain array — read positionally.
  const r = (await publicClient().readContract({
    ...moduleFor(module),
    functionName: "getSession",
  })) as unknown as [Address, bigint, bigint, bigint, bigint, boolean];
  return {
    sessionKey: r[0],
    expiresAt: r[1],
    perTxCap: r[2],
    dailyCap: r[3],
    dailySpent: r[4],
    active: r[5],
  };
}

export async function onchainPauseState(module: Address) {
  const pub = publicClient();
  const pausedBy = (await pub.readContract({
    ...moduleFor(module),
    functionName: "pausedBy",
  })) as unknown as bigint;
  const revoked = (await pub.readContract({
    ...moduleFor(module),
    functionName: "revoked",
  })) as unknown as boolean;
  return { pausedBy: Number(pausedBy), revoked };
}

// ---------------------------------------------------------------- writes
async function sendTx(hash: `0x${string}`): Promise<`0x${string}`> {
  const pub = publicClient();
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("Transaction reverted on-chain");
  return receipt.transactionHash;
}


// Minimal Safe setup ABI (Safe.setup) + factory — for step 1 of onchain onboarding.
export const SAFE_SETUP_ABI = [
  {
    type: "function",
    name: "setup",
    stateMutability: "nonpayable",
    inputs: [
      { name: "_owners", type: "address[]" },
      { name: "_threshold", type: "uint256" },
      { name: "to", type: "address" },
      { name: "data", type: "bytes" },
      { name: "fallbackHandler", type: "address" },
      { name: "paymentToken", type: "address" },
      { name: "payment", type: "uint256" },
      { name: "paymentReceiver", type: "address" },
    ],
    outputs: [],
  },
] as const;

export const SAFE_FACTORY_ABI = [
  {
    type: "function",
    name: "createProxyWithNonce",
    stateMutability: "nonpayable",
    inputs: [
      { name: "_singleton", type: "address" },
      { name: "initializer", type: "bytes" },
      { name: "saltNonce", type: "uint256" },
    ],
    outputs: [{ name: "proxy", type: "address" }],
  },
] as const;

export const SAFE_SINGLETON = env.NEXT_PUBLIC_SAFE_SINGLETON as Address | undefined;
export const SAFE_FACTORY = env.NEXT_PUBLIC_SAFE_FACTORY as Address | undefined;

/** The live SafeProxyFactory address (for decoding deploy receipts). */
export async function onchainSafeFactory(): Promise<Address> {
  if (!SAFE_FACTORY) throw new Error("Safe factory not configured");
  return SAFE_FACTORY;
}

/**
 * Tx 0 of onchain onboarding: deploy the agent's Safe — agent key as SOLE
 * owner, threshold 1 (the guardian is never an owner). saltNonce = timestamp.
 */
export function onchainDeploySafeTx(agentKey: Address, saltNonce: bigint) {
  if (!SAFE_FACTORY || !SAFE_SINGLETON) throw new Error("Safe factory not configured");
  const initializer = encodeFunctionData({
    abi: SAFE_SETUP_ABI,
    functionName: "setup",
    args: [[agentKey], 1n, "0x0000000000000000000000000000000000000000", "0x", "0x0000000000000000000000000000000000000000", "0x0000000000000000000000000000000000000000", 0n, "0x0000000000000000000000000000000000000000"],
  });
  return {
    to: SAFE_FACTORY,
    value: 0n,
    data: encodeFunctionData({
      abi: SAFE_FACTORY_ABI,
      functionName: "createProxyWithNonce",
      args: [SAFE_SINGLETON, initializer, saltNonce],
    }),
  };
}

/**
 * Guardian onboarding = tx sequence sent from the guardian wallet, in order:
 *   1. crdd.approve(feeRouter, amount) — only when allowance < amount
 *   2. payInCRDD(router, safe, amount) — swaps nothing; guardian pays the fee
 *      in CRDD it already holds (testnet mint / production Get CRDD flow)
 *   3. createAgent(safe, name, mandate, agentKey, expiry, caps) — reverts
 *      unless (2) verified. Returns the deployed AgentSessionModule.
 * The agent-signed enableModule step is NOT here: the agent runtime does it
 * against its own Safe (see DeployTestnetFlow step 4 in agents-contracts).
 * Amount resolution: pass amount = feeCrddAmount() read live via onchainFeeCrdd().
 */
export function onchainOnboardTxList(opts: {
  safe: Address;
  crdd: Address;
  amount: bigint;
  name: string;
  mandateURI: string;
  agentKey: Address;
  sessionExpiry: bigint;
  perTxCapWei: bigint;
  dailyCapWei: bigint;
  unrestricted: boolean;
}) {
  if (!CONTRACTS) throw new Error("onchain mode not configured");
  return [
    {
      to: opts.crdd,
      value: 0n,
      data: encodeFunctionData({
        abi: ERC20_ABI,
        functionName: "approve",
        args: [CONTRACTS!.feeRouter, opts.amount],
      }),
    },
    {
      to: CONTRACTS!.feeRouter,
      value: 0n,
      data: encodeFunctionData({
        abi: FEE_ROUTER_ABI,
        functionName: "payInCRDD",
        args: [opts.safe, opts.amount],
      }),
    },
    {
      to: CONTRACTS.registry,
      value: 0n,
      data: encodeFunctionData({
        abi: AGENT_REGISTRY_ABI,
        functionName: "createAgent",
        args: [
          {
            safe: opts.safe,
            name: opts.name,
            mandateURI: opts.mandateURI,
            agentKey: opts.agentKey,
            sessionExpiry: opts.sessionExpiry,
            perTxCap: opts.perTxCapWei,
            dailyCap: opts.dailyCapWei,
            unrestricted: opts.unrestricted,
          },
        ],
      }),
    },
  ];
}

/** Registration-only tx list (fee already settled for this Safe — resume). */
export function onchainRegisterOnlyTxList(opts: {
  safe: Address;
  name: string;
  mandateURI: string;
  agentKey: Address;
  sessionExpiry: bigint;
  perTxCapWei: bigint;
  dailyCapWei: bigint;
  unrestricted: boolean;
}) {
  if (!CONTRACTS) throw new Error("onchain mode not configured");
  return [
    {
      to: CONTRACTS.registry,
      value: 0n,
      data: encodeFunctionData({
        abi: AGENT_REGISTRY_ABI,
        functionName: "createAgent",
        args: [
          {
            safe: opts.safe,
            name: opts.name,
            mandateURI: opts.mandateURI,
            agentKey: opts.agentKey,
            sessionExpiry: opts.sessionExpiry,
            perTxCap: opts.perTxCapWei,
            dailyCap: opts.dailyCapWei,
            unrestricted: opts.unrestricted,
          },
        ],
      }),
    },
  ];
}

/** Guardian wallet (injected) with the configured chain attached. */
export async function onchainWallet() {
  const w = walletClient();
  const [from] = await w.getAddresses();
  return { w, from };
}

/** Guardian-only pause (restrictive — one signature by design). */
export async function onchainPause(module: Address): Promise<`0x${string}`> {
  const w = walletClient();
  const [from] = await w.getAddresses();
  const hash = await w.sendTransaction({
    to: module,
    data: encodeFunctionData({ abi: AGENT_SESSION_MODULE_ABI, functionName: "pause" }),
    account: from,
  });
  return sendTx(hash);
}

export async function onchainResume(module: Address): Promise<`0x${string}`> {
  const w = walletClient();
  const [from] = await w.getAddresses();
  const hash = await w.sendTransaction({
    to: module,
    data: encodeFunctionData({ abi: AGENT_SESSION_MODULE_ABI, functionName: "resume" }),
    account: from,
  });
  return sendTx(hash);
}

/**
 * 2-of-2 widening needs the AGENT key's EIP-191 co-signature over the
 * chain-bound digest. The agent runtime (Hermes/OpenClaw side) produces
 * `agentSignature`; the guardian submits. This app submits what the agent
 * signed — the agent runtime generates signatures per its own wallet-safety policy.
 */
export async function onchainWidenAllowTarget(
  module: Address,
  target: Address,
  selector: `0x${string}`,
  agentSignature: `0x${string}`
): Promise<`0x${string}`> {
  const w = walletClient();
  const [from] = await w.getAddresses();
  const hash = await w.sendTransaction({
    to: module,
    data: encodeFunctionData({
      abi: AGENT_SESSION_MODULE_ABI,
      functionName: "widenAllowTarget",
      args: [target, selector, agentSignature],
    }),
    account: from,
  });
  return sendTx(hash);
}

export async function onchainWidenSession(
  module: Address,
  args: {
    sessionKey: Address;
    expiresAt: bigint;
    perTxCapWei: bigint;
    dailyCapWei: bigint;
  },
  agentSignature: `0x${string}`
): Promise<`0x${string}`> {
  const w = walletClient();
  const [from] = await w.getAddresses();
  const hash = await w.sendTransaction({
    to: module,
    data: encodeFunctionData({
      abi: AGENT_SESSION_MODULE_ABI,
      functionName: "widenSession",
      args: [args.sessionKey, args.expiresAt, args.perTxCapWei, args.dailyCapWei, agentSignature],
    }),
    account: from,
  });
  return sendTx(hash);
}

/** Guardian rotate (tighten-only; widening params revert without co-sig). */
export async function onchainRotateSession(
  module: Address,
  args: { sessionKey: Address; expiresAt: bigint; perTxCapWei: bigint; dailyCapWei: bigint }
): Promise<`0x${string}`> {
  const w = walletClient();
  const [from] = await w.getAddresses();
  const hash = await w.sendTransaction({
    to: module,
    data: encodeFunctionData({
      abi: AGENT_SESSION_MODULE_ABI,
      functionName: "rotateSession",
      args: [args.sessionKey, args.expiresAt, args.perTxCapWei, args.dailyCapWei],
    }),
    account: from,
  });
  return sendTx(hash);
}
