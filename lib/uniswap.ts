// Uniswap V3 swap support for the CRDD widget — Arbitrum One.
// Verified live 2026-12-20:
//   CRDD            0x239f89d0a2484f548a43d40244823623f3732a8b  (symbol CRDD, 18 dec)
//   WETH (canonical) 0x82aF49447D8a07e3bd95BD0d56f35241523fBab1
//   CRDD/WETH pool   0xc8e10a6f61352c8e8b6c8c61ea2b350147aa4982  (fee 1%, token0=CRDD)
//   QuoterV2         0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6  (quote verified)
//   SwapRouter02     0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45  (code verified)
// Buyer path: exactInputSingle, ETH attached (router wraps to WETH) — ONE
// signature, NO token approvals. amountOutMinimum guards slippage/MEV.
import { createPublicClient, http, type Address } from "viem";
import { arbitrum } from "wagmi/chains";

// Literal lookups only — see lib/contracts.ts: dynamic process.env[k] is never
// inlined into the browser bundle by Next.js.
const env = {
  NEXT_PUBLIC_CRDD_ARBITRUM: process.env.NEXT_PUBLIC_CRDD_ARBITRUM,
  NEXT_PUBLIC_ARBITRUM_RPC: process.env.NEXT_PUBLIC_ARBITRUM_RPC,
} as Record<string, string | undefined>;

export const CRDD_ARBITRUM =
  (env.NEXT_PUBLIC_CRDD_ARBITRUM ?? "0x239f89d0a2484f548a43d40244823623f3732a8b") as Address;
export const WETH_ARBITRUM = "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1" as Address;
export const UNI_POOL_FEE = 10000; // 1%
export const QUOTER_V2 = "0xb27308f9F90D607463bb33eA1BeBb41C27CE5AB6" as Address;
export const SWAP_ROUTER_02 = "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45" as Address;
// SwapRouter02 (above) pulls tokens via Permit2 — attached ETH does NOT auto-wrap,
// so ETH-in swaps revert (sim-verified 2026-12-21). The V1 Smart Router wraps
// attached ETH natively: ETH-in + exactInputSingle + msg.value = single-tx buy.
export const SWAP_ROUTER_V1 = "0xE592427A0AEce92De3Edee1F18E0157C05861564" as Address;

// ETH-in hard cap: pool depth is ~1.2 WETH; bigger sizes nuke the price.
export const MAX_ETH_IN = 0.2;
export const WARN_ETH_IN = 0.05;
/** 0.0000005 ETH — buys below this are dust against the 1% pool's tick granularity. */
export const MIN_ETH_WEI = 500_000_000_000n;
export const SLIPPAGE_NUMERATOR = 98n; // amountOutMinimum = quote * 98% (2% buffer over 1% fee tier)

export const arbitrumPublic = createPublicClient({
  chain: arbitrum,
  transport: http(env.NEXT_PUBLIC_ARBITRUM_RPC ?? "https://arb1.arbitrum.io/rpc"),
});

// NOTE: 0xb273…5AB6 on Arbitrum is the LEGACY Quoter — flat args, and the
// argument order is (tokenIn, tokenOut, FEE, amountIn, sqrtPriceLimitX96):
// fee comes BEFORE amountIn. The V2-style order/struct reverts here (verified).
// SwapRouter02's exactInputSingle DOES use the struct form (that ABI stays).
export const QUOTER_ABI = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    stateMutability: "view",
    inputs: [
      { name: "tokenIn", type: "address" },
      { name: "tokenOut", type: "address" },
      { name: "fee", type: "uint24" },
      { name: "amountIn", type: "uint256" },
      { name: "sqrtPriceLimitX96", type: "uint160" },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
] as const;

export const SWAP_ROUTER_ABI = [
  {
    type: "function",
    name: "exactInputSingle",
    stateMutability: "payable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "fee", type: "uint24" },
          { name: "recipient", type: "address" },
          { name: "deadline", type: "uint256" },
          { name: "amountIn", type: "uint256" },
          { name: "amountOutMinimum", type: "uint256" },
          { name: "sqrtPriceLimitX96", type: "uint160" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
] as const;

export const ERC20_BALANCE_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
] as const;

/** Live CRDD-out quote for a given ETH-in (18-dec both sides). */
export async function quoteCrddOut(amountInWei: bigint): Promise<bigint> {
  return (await arbitrumPublic.readContract({
    address: QUOTER_V2,
    abi: QUOTER_ABI,
    functionName: "quoteExactInputSingle",
    args: [WETH_ARBITRUM, CRDD_ARBITRUM, UNI_POOL_FEE, amountInWei, 0n],
  })) as bigint;
}

/** Reverse quote: CRDD-in → ETH-out (same legacy Quoter, flipped direction). */
export async function quoteEthOut(crddInWei: bigint): Promise<bigint> {
  return (await arbitrumPublic.readContract({
    address: QUOTER_V2,
    abi: QUOTER_ABI,
    functionName: "quoteExactInputSingle",
    args: [CRDD_ARBITRUM, WETH_ARBITRUM, UNI_POOL_FEE, crddInWei, 0n],
  })) as bigint;
}

export async function crddBalanceOf(owner: Address): Promise<bigint> {
  return (await arbitrumPublic.readContract({
    address: CRDD_ARBITRUM,
    abi: ERC20_BALANCE_ABI,
    functionName: "balanceOf",
    args: [owner],
  })) as bigint;
}

/** ETH balance on Arbitrum for the payer. */
export async function arbitrumEthBalance(owner: Address): Promise<bigint> {
  return await arbitrumPublic.getBalance({ address: owner });
}
