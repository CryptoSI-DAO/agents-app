"use client";

// wagmi wallet stack — EIP-6963 auto-discovers every installed browser wallet
// (MetaMask, Rabby, Brave, …); Coinbase Smart Wallet + WalletConnect QR included.
// Injected + Coinbase work with NO config; WalletConnect unlocks when
// NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is set (free at cloud.walletconnect.com).
// RainbowKit can replace this modal later — it hard-requires a projectId.
import { createConfig, http } from "wagmi";
import { sepolia } from "wagmi/chains";
import { injected, coinbaseWallet, walletConnect } from "wagmi/connectors";

const WC_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;

export const walletConnectConfigured =
  typeof WC_PROJECT_ID === "string" && WC_PROJECT_ID.trim().length >= 11;

export const config = createConfig({
  chains: [sepolia],
  connectors: [
    injected(), // EIP-6963: one connector, discovers ALL installed wallets
    coinbaseWallet({ appName: "CryptoSI DAO Agents", preference: "all" }),
    ...(walletConnectConfigured
      ? [walletConnect({ projectId: WC_PROJECT_ID!.trim() })]
      : []),
  ],
  transports: {
    [sepolia.id]: http(
      process.env.NEXT_PUBLIC_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com"
    ),
  },
});

declare module "wagmi" {
  interface Register {
    config: typeof config;
  }
}
