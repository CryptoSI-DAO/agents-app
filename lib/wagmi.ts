"use client";

// wagmi wallet stack — EIP-6963 auto-discovers every installed browser wallet
// (MetaMask, Rabby, Brave, …); Coinbase Smart Wallet + WalletConnect QR included.
// Injected + Coinbase need no projectId; WalletConnect QR activates when
// NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is set (free at cloud.walletconnect.com).
// Chains: Sepolia (agent onboarding/pay) + Arbitrum One (CRDD swap widget).
import { createConfig, http } from "wagmi";
import { sepolia, arbitrum } from "wagmi/chains";
import { injected, coinbaseWallet, walletConnect } from "wagmi/connectors";

const wcProjectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";

const connectors = [
  injected({ shimDisconnect: true }),
  coinbaseWallet({ appName: "CryptoSI DAO Agents", preference: "all" }),
  ...(wcProjectId
    ? [walletConnect({ projectId: wcProjectId, showQrModal: true })]
    : []),
];

export const config = createConfig({
  chains: [sepolia, arbitrum],
  connectors,
  transports: {
    [sepolia.id]: http(process.env.NEXT_PUBLIC_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com"),
    [arbitrum.id]: http(process.env.NEXT_PUBLIC_ARBITRUM_RPC ?? "https://arb1.arbitrum.io/rpc"),
  },
});

/** True when a WalletConnect Cloud projectId is present (QR row active). */
export const walletConnectConfigured = Boolean(wcProjectId);

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}