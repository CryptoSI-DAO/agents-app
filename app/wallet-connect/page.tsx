"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Pill, Card } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";
import { loadAgents } from "@/lib/store";

const WALLETS = [
  { name: "MetaMask", desc: "Browser extension", tag: "Popular" },
  { name: "Coinbase Wallet", desc: "Mobile or extension", tag: null },
  { name: "WalletConnect", desc: "QR code scan", tag: null },
  { name: "Rabby", desc: "Security-first extension", tag: null },
];

// Prototype guardian identity. Production: wagmi/viem connect.
const DEMO_GUARDIAN = "0xAa019B4c8D2E10f7a3B91C64E5d2a71F0891F3e2";

export default function WalletConnectPage() {
  const [connected, setConnected] = useState<string | null>(null);
  const [chain, setChain] = useState<string>("Base");

  useEffect(() => {
    try {
      setConnected(window.localStorage.getItem("cryptosi-guardian"));
    } catch {}
  }, []);

  function connect(name: string) {
    setConnected(name);
    try {
      window.localStorage.setItem("cryptosi-guardian", name);
    } catch {}
  }

  if (connected) {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="text-3xl font-extrabold tracking-tight text-blue dark:text-white">
          Connected via {connected}
        </h1>
        <Card className="mt-8">
          <div className="flex items-center justify-between">
            <span className="rounded-full bg-blue10 px-3 py-1 text-xs font-semibold text-blue dark:bg-navy dark:text-blue20">
              {chain}
            </span>
            <FullAddress address={DEMO_GUARDIAN} className="text-ink dark:text-white" />
          </div>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <div className="rounded-xl bg-blue10 p-4 dark:bg-navy">
              <p className="text-xs font-semibold text-ink/60 dark:text-blue20">CRDD balance</p>
              <CrddBalance />
            </div>
            <div className="rounded-xl bg-blue10 p-4 dark:bg-navy">
              <p className="text-xs font-semibold text-ink/60 dark:text-blue20">Active agents</p>
              <AgentCount />
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/get-crdd">
              <Pill variant="outline">Get CRDD</Pill>
            </Link>
            <Link href="/">
              <Pill>Go to Dashboard</Pill>
            </Link>
            <Pill
              variant="ghost"
              onClick={() => {
                setConnected(null);
                try {
                  window.localStorage.removeItem("cryptosi-guardian");
                } catch {}
              }}
            >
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
        {WALLETS.map((w) => (
          <button
            key={w.name}
            onClick={() => connect(w.name)}
            className="rounded-card border border-blue20 bg-white p-5 text-left transition-colors hover:bg-blue10 dark:bg-navypanel dark:hover:bg-navypanel-hover"
          >
            <div className="flex items-center justify-between">
              <p className="font-bold text-blue dark:text-white">{w.name}</p>
              {w.tag && (
                <span className="rounded-full bg-blue10 px-2 py-0.5 text-xs font-semibold text-blue dark:bg-navy dark:text-blue20">
                  {w.tag}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-ink/70 dark:text-blue20">{w.desc}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

function CrddBalance() {
  const [b, setB] = useState(0);
  useEffect(() => {
    try {
      setB(Number(window.localStorage.getItem("cryptosi-crdd-balance") ?? "0"));
    } catch {}
  }, []);
  return <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">{b.toLocaleString()} CRDD</p>;
}

function AgentCount() {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(loadAgents().length);
  }, []);
  return <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">{n} wallets</p>;
}
