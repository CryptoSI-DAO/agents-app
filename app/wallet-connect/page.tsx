"use client";

// Real wallet connect — wagmi v2. Click a wallet → the wallet itself opens
// (extension popup / QR). No demo stubs: address + balance are live reads.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount, useBalance, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { sepolia } from "wagmi/chains";
import { Pill, Card } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";
import { loadAgents } from "@/lib/store";
import { walletConnectConfigured } from "@/lib/wagmi";

export default function WalletConnectPage() {
  const { address, isConnected, chainId, connector } = useAccount();
  const { connectors, connectAsync, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  const [mounted, setMounted] = useState(false);
  const [connectErr, setConnectErr] = useState<string | null>(null);
  const [agentCount, setAgentCount] = useState(0);
  // Mobile Safari/Chrome have no injected provider — the injected row is a dead
  // end there. MetaMask's recommended pattern: deep-link into their in-app
  // browser, where this same page reconnects via normal injected connect.
  const [mmDeepLink, setMmDeepLink] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    setAgentCount(loadAgents().length);
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const hasInjected = Boolean((window as { ethereum?: unknown }).ethereum);
    if (mobile && !hasInjected) {
      setMmDeepLink(
        `https://metamask.app.link/dapp/${window.location.host}${window.location.pathname}`
      );
    }
  }, []);

  // Write-through: the dashboard reads the guardian from localStorage.
  useEffect(() => {
    try {
      if (isConnected && address) {
        window.localStorage.setItem("cryptosi-guardian", address);
      } else if (!isConnected) {
        window.localStorage.removeItem("cryptosi-guardian");
      }
    } catch {}
  }, [isConnected, address]);

  const { data: balance } = useBalance({ address });

  async function handleConnect(id: string) {
    setConnectErr(null);
    const c = connectors.find((x) => x.uid === id);
    if (!c) return;
    try {
      await connectAsync({ connector: c });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setConnectErr(
        /rejected/i.test(msg)
          ? "Request rejected in the wallet — nothing signed."
          : msg
      );
    }
  }

  if (!mounted) {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-blue dark:text-white">
          Connect guardian wallet
        </h1>
        <p className="mt-2 text-ink/70 dark:text-blue20">Loading wallet list…</p>
      </div>
    );
  }

  if (isConnected && address) {
    const wrongChain = chainId !== undefined && chainId !== sepolia.id;
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-blue dark:text-white">
          Guardian connected
        </h1>
        <Card className="mt-8">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-blue10 px-3 py-1 text-xs font-semibold text-blue dark:bg-navy dark:text-blue20">
              {wrongChain
                ? `Wrong network — app runs on ${sepolia.name}`
                : sepolia.name}
            </span>
            <FullAddress address={address} className="text-ink dark:text-white" />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="rounded-xl bg-blue10 p-4 dark:bg-navy">
              <p className="text-xs font-semibold text-ink/60 dark:text-blue20">
                Wallet
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">
                {connector?.name ?? "Injected"}
              </p>
            </div>
            <div className="rounded-xl bg-blue10 p-4 dark:bg-navy">
              <p className="text-xs font-semibold text-ink/60 dark:text-blue20">
                ETH balance
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">
                {balance
                  ? `${Number(balance.formatted).toLocaleString(undefined, {
                      maximumFractionDigits: 4,
                    })} ${balance.symbol}`
                  : "—"}
              </p>
            </div>
          </div>
          {wrongChain && (
            <div className="mt-4 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
              <p className="text-sm text-ink/80 dark:text-blue20">
                Switch your wallet to {sepolia.name} to manage agents.
              </p>
              <Pill onClick={() => switchChain({ chainId: sepolia.id })}>
                Switch to {sepolia.name}
              </Pill>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/">
              <Pill>Go to Dashboard</Pill>
            </Link>
            <Link href="/new">
              <Pill variant="outline">Create Agent Wallet</Pill>
            </Link>
            <Pill variant="ghost" onClick={() => disconnect()}>
              Disconnect wallet
            </Pill>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Connect guardian wallet
      </h1>
      <p className="mt-2 text-ink/70 dark:text-blue20">
        Choose a wallet to sign guardian policies and manage your agent accounts.
      </p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        {mmDeepLink && (
          <a
            href={mmDeepLink}
            className="flex items-center gap-4 rounded-card border border-blue20 bg-white p-5 text-left transition-colors hover:bg-blue10 dark:border-blue20/50 dark:bg-navypanel dark:hover:bg-navypanel-hover sm:col-span-2"
          >
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#f6851b]/10 text-xl"
            >
              🦊
            </span>
            <span>
              <p className="font-bold text-blue dark:text-white">MetaMask</p>
              <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
                You&apos;re on mobile — tap to continue inside the MetaMask app,
                then hit Connect there.
              </p>
            </span>
          </a>
        )}
        {connectors
          .filter((c) => !(mmDeepLink && c.type === "injected"))
          .map((c) => (
          <button
            key={c.uid}
            disabled={isPending}
            onClick={() => handleConnect(c.uid)}
            className="rounded-card border border-blue20 bg-white p-5 text-left transition-colors hover:bg-blue10 disabled:opacity-50 dark:bg-navypanel dark:hover:bg-navypanel-hover"
          >
            <div className="flex items-center justify-between">
              <p className="font-bold text-blue dark:text-white">{c.name}</p>
              {c.type === "injected" && (
                <span className="rounded-full bg-blue10 px-2 py-0.5 text-xs font-semibold text-blue dark:bg-navy dark:text-blue20">
                  Browser
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
              {c.type === "coinbaseWallet"
                ? "Smart Wallet — mobile or extension"
                : c.type === "walletConnect"
                ? "Any mobile wallet — QR code"
                : "Detected browser extension"}
            </p>
          </button>
        ))}
        {!walletConnectConfigured && (
          <div className="rounded-card border border-dashed border-blue20 p-5 text-left sm:col-span-2">
            <p className="text-sm text-ink/60 dark:text-blue20/80">
              On mobile? The MetaMask option above opens this site inside the
              MetaMask app. Any other wallet works from its own in-app browser —
              or desktop, where browser extensions are detected automatically.
            </p>
          </div>
        )}
      </div>
      {(connectErr || error) && (
        <p className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300">
          {connectErr ?? error?.message}
        </p>
      )}
      {agentCount > 0 && (
        <p className="mt-4 text-sm text-ink/60 dark:text-blue20/80">
          {agentCount} agent {agentCount === 1 ? "wallet" : "wallets"} already in
          your roster.
        </p>
      )}
    </div>
  );
}
