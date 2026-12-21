"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAccount, useChainId } from "wagmi";
import { sepolia } from "wagmi/chains";
import { agentAddressFromPubkey } from "@/lib/agentKey";
import { CRDD_PER_WALLET_RECORD, TREASURY_ADDRESS, type PermissionKey } from "@/lib/types";
import { Pill, Card } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";
import { saveAgents, loadAgents } from "@/lib/store";
import type { AgentWallet } from "@/lib/types";
import { randomAddress } from "@/lib/demo";

const RATE = 2000; // 1 ETH = 2,000 CRDD (prototype static rate; production: 30–60 min TWAP + ceiling)

type PayState = "review" | "signing" | "pending" | "confirmed" | "rejected";

function PayInner() {
  const params = useSearchParams();
  const { address: payerAddress, isConnected } = useAccount();
  const chainId = useChainId();
  const runtime = params.get("runtime") ?? "hermes";
  const pubkey = params.get("key") ?? "";
  // The agent's ACCOUNT ADDRESS, derived from its public key. The 66/130-char
  // pubkey is NOT an address — the Safe owner slot and the registry take the
  // derived address.
  const agentAddress = useMemo(
    () => agentAddressFromPubkey(pubkey) ?? ("" as `0x${string}` | ""),
    [pubkey]
  );
  const name = params.get("name") ?? "";
  // Allowed networks (multi-select from Step 3). Fallback for legacy single-chain links.
  const chains = useMemo<string[]>(() => {
    const raw = params.get("chains");
    if (raw) {
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length > 0) return arr.map(String);
      } catch {}
    }
    const legacy = params.get("chain");
    return legacy ? [legacy] : [];
  }, [params]);
  const perms = useMemo<Record<PermissionKey, boolean>>(() => {
    try {
      return JSON.parse(params.get("perms") ?? "{}");
    } catch {
      return { daos: false, defi: false, trading: true, flush: false };
    }
  }, [params]);
  const guardian = params.get("guardian") ?? "";

  const flushSelected = !!perms.flush;
  const totalCrdd = CRDD_PER_WALLET_RECORD + (flushSelected ? 10 : 0);
  const ethCost = totalCrdd / RATE;

  const [crddBalance, setCrddBalance] = useState<number>(0);
  const [state, setState] = useState<PayState>("review");
  const [txHash, setTxHash] = useState<string>("");
  const [safeAddress, setSafeAddress] = useState<string>("");
  const [err, setErr] = useState<string>("");
  const [mode, setMode] = useState<"demo" | "onchain">("demo");
  const [chainName, setChainName] = useState<string>("");

  useEffect(() => {
    (async () => {
      const { MODE, CONTRACTS, onchainCrddBalance } = await import("@/lib/contracts");
      setMode(MODE);
      if (CONTRACTS) setChainName(CONTRACTS.chainName);
      if (MODE === "onchain" && payerAddress) {
        try {
          // 18-dec CRDD; drop last 12 digits before Number() to stay in safe range
          const bal = await onchainCrddBalance(payerAddress as `0x${string}`);
          setCrddBalance(Number(bal / 10n ** 12n) / 1e6);
        } catch {}
      } else {
        try {
          setCrddBalance(Number(window.localStorage.getItem("cryptosi-crdd-balance") ?? "0"));
        } catch {}
      }
    })();
  }, [payerAddress]);

  const insufficient = crddBalance < totalCrdd;

  async function payOnchain() {
    setState("signing");
    try {
      const { MODE, onchainDeploySafeTx, onchainOnboardTxList, onchainWallet } = await import("@/lib/contracts");
      if (MODE !== "onchain") throw new Error("not in onchain mode");
      if (!agentAddress) throw new Error("Agent public key missing or invalid");
      const { w, from } = await onchainWallet();

      // tx 0: deploy the agent Safe (agent key sole owner)
      const salt = BigInt(Date.now());
      const safeTx = onchainDeploySafeTx(agentAddress, salt);
      const h0 = await w.sendTransaction({ account: from, ...safeTx });
      const pub = (await import("viem")).createPublicClient({
        transport: (await import("viem")).http("https://eth.llamarpc.com"),
      });
      const r0 = await pub.waitForTransactionReceipt({ hash: h0 });
      if (r0.status !== "success") throw new Error("Safe deployment reverted");
      // derive proxy address from the deployment receipt logs
      const log = r0.logs.find((l) => l.topics.length > 0);
      const data0 = r0.logs[0]?.data as `0x${string}` | undefined;
      // SafeProxy emits ProxyCreation(address) — proxy address is the first topic word
      const proxyTopic = log?.topics[1] as `0x${string}` | undefined;
      const safeAddr = (proxyTopic && ("0x" + proxyTopic.slice(26))) as `0x${string}`;

      // tx 1+2: approve + payInCRDD fee, then registration (createAgent
      // reverts if fee unverified). Amount = live feeCrddAmount() read.
      const amount = await (await import("@/lib/contracts")).onchainFeeCrdd();
      const crdd = await (await import("@/lib/contracts")).onchainCrddToken();
      const bal = await (await import("@/lib/contracts")).onchainCrddBalance(from);
      if (bal < amount) {
        throw new Error(
          `Guardian wallet needs ${(Number(amount) / 1e18).toLocaleString()} CRDD — has ${(Number(bal) / 1e18).toLocaleString()}. Use the Get CRDD flow first.`
        );
      }
      const txs = onchainOnboardTxList({
        safe: safeAddr,
        crdd,
        amount,
        name: name || "Agent",
        mandateURI: "ipfs://pending",
        agentKey: agentAddress,
        sessionExpiry: BigInt(Date.now() + 90 * 86400000) * 1_000_000n,
        perTxCapWei: 500_000_000_000_000_000n, // 0.5 ETH — same demo defaults
        dailyCapWei: 500_000_000_000_000_000n,
      });
      const hashes: string[] = [];
      for (const t of txs) {
        const h = await w.sendTransaction({ account: from, to: t.to, data: t.data, value: t.value });
        const r = await pub.waitForTransactionReceipt({ hash: h });
        if (r.status !== "success") throw new Error("Transaction reverted on-chain");
        hashes.push(h);
      }
      setTxHash(hashes[hashes.length - 1] ?? h0);
      void data0;
      setSafeAddress(safeAddr);
      setState("confirmed");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Wallet rejected or chain error");
      setState("rejected");
    }
  }

  function payDemo() {
    setState("signing");
    // Prototype: simulate wallet signature → on-chain confirmation.
    setTimeout(() => {
      setState("pending");
      const hash =
        "0x" + Array.from({ length: 64 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
      setTxHash(hash);
      setTimeout(() => {
        // Demo mode still binds the agent's REAL derived address (no random
        // stub) so the roster and the eventual onchain upgrade agree.
        const addr = agentAddress || randomAddress();
        const now = Date.now();
        const agent: AgentWallet = {
          name: name || "Agent",
          address: addr,
          runtime,
          chain: chains[0] ?? "Ethereum",
          chains,
          status: "Probation",
          permissions: perms,
          dailyCap: 500,
          sessionExpiresAt: now + 90 * 86400000,
          probation: true,
          createdAt: now,
          balances: { crdd: 0, eth: 0, usdc: 0 },
          actions: [
            { ts: now, label: "Wallet record created", status: "Confirmed" },
            { ts: now, label: "Guardian policy initialized", status: "Confirmed" },
            { ts: now, label: `Networks allowed: ${chains.join(", ")}`, status: "Confirmed" },
          ],
        };
        saveAgents([...loadAgents(), agent]);
        try {
          window.localStorage.setItem(
            "cryptosi-crdd-balance",
            String(crddBalance - totalCrdd)
          );
        } catch {}
        setState("confirmed");
      }, 2200);
    }, 1200);
  }

  function pay() {
    if (mode === "onchain") void payOnchain();
    else payDemo();
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href={`/new/options?runtime=${runtime}&key=${encodeURIComponent(pubkey)}`}
        className="text-sm font-semibold text-blue hover:underline dark:text-blue20"
      >
        ← Back
      </Link>
      <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-blue20">Step 4 of 4</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Final stage
      </h1>

      <Card className="mt-8">
        <p className="text-sm font-semibold text-ink/60 dark:text-blue20">
          {mode === "onchain" ? "Fee — paid in CRDD you hold" : "Swap"}
        </p>
        {mode === "onchain" ? (
          <p className="mt-1 font-mono text-sm text-ink dark:text-white">
            {totalCrdd.toLocaleString()} CRDD (live feeCrddAmount read)
          </p>
        ) : (
          <>
            <p className="mt-1 font-mono text-sm text-ink dark:text-white">1 ETH = 2,000 CRDD</p>
            <div className="mt-1 text-xs text-ink/60 dark:text-blue20/80">
              Demo mode: balance is simulated. Onchain mode pays the real fee in CRDD.
            </div>
          </>
        )}

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-card border border-blue20 p-4 dark:bg-navy">
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">You pay</p>
            <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">
              {ethCost.toFixed(4)} ETH
            </p>
            <p className="text-xs text-ink/60 dark:text-blue20">≈ ${ (totalCrdd).toFixed(2) }</p>
          </div>
          <div className="rounded-card border border-blue20 p-4 dark:bg-navy">
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">You receive</p>
            <p className="mt-1 font-mono text-lg font-bold text-ink dark:text-white">
              {totalCrdd} CRDD
            </p>
            <p className="text-xs text-ink/60 dark:text-blue20">swapped in the same flow</p>
          </div>
        </div>

        <div className="mt-6 border-t border-blue20 pt-4 dark:border-blue20/50">
          <p className="text-sm font-semibold text-ink dark:text-white">Invoice</p>
          <dl className="mt-3 space-y-2 text-sm">
            <Row label="Agent" value={name || "—"} />
            <Row label="Agent address (from pubkey)" value={agentAddress || "— invalid key —"} />
            <Row label="Allowed networks" value={chains.length ? chains.join(", ") : "—"} />
            <Row label="Model selection" value="Free" />
            <Row label="DAOs" value={perms.daos ? "Free" : "—"} />
            <Row label="DeFi" value={perms.defi ? "Free" : "—"} />
            <Row label="Trading" value={perms.trading ? "Free" : "—"} />
            <Row label="Flush to guardian wallet" value={flushSelected ? "10 CRDD" : "—"} />
            <Row label="Creating wallet record" value={`${CRDD_PER_WALLET_RECORD} CRDD`} />
          </dl>
          <div className="mt-4 flex items-center justify-between border-t border-blue20 pt-3 dark:border-blue20/50">
            <p className="font-extrabold text-ink dark:text-white">Total</p>
            <p className="text-right">
              <span className="font-mono font-bold text-ink dark:text-white">{totalCrdd} CRDD</span>
              <span className="ml-2 text-sm text-ink/60 dark:text-blue20">(${totalCrdd.toFixed(2)})</span>
            </p>
          </div>
        </div>

        <div className="mt-6">
          <p className="text-xs font-semibold text-ink/60 dark:text-blue20">
            Treasury — payment goes to this address, shown in full
          </p>
          <FullAddress address={TREASURY_ADDRESS} className="mt-1 text-ink dark:text-blue20" />
        </div>

        <div className="mt-6 flex flex-col items-stretch gap-3">
          {state === "review" && (
            <Pill
              onClick={pay}
              disabled={insufficient || !agentAddress || (mode === "onchain" && (!isConnected || chainId !== sepolia.id))}
              className="w-full"
            >
              {!agentAddress
                ? "Invalid agent public key — go back to Step 2"
                : mode === "onchain" && !isConnected
                ? "Connect your guardian wallet to pay"
                : mode === "onchain" && chainId !== sepolia.id
                ? `Switch wallet to ${sepolia.name} to pay`
                : insufficient
                ? `Insufficient CRDD — need ${totalCrdd}`
                : "PAY"}
            </Pill>
          )}
          {state === "signing" && (
            <Pill disabled className="w-full">
              Confirm in wallet…
            </Pill>
          )}
          {state === "pending" && (
            <Pill disabled className="w-full">
              Payment pending — waiting for on-chain confirmation…
            </Pill>
          )}
          {state === "rejected" && (
            <>
              <div className="rounded-xl border border-danger-light px-4 py-3 text-sm text-danger-light dark:border-danger-dark dark:text-danger-dark">
                Signature rejected or RPC error. Nothing was charged — try again.
              </div>
              <Pill onClick={() => setState("review")} className="w-full">
                Retry payment
              </Pill>
            </>
          )}
          {insufficient && state === "review" && (
            <Link href="/get-crdd" className="text-center text-sm font-semibold text-blue underline dark:text-blue20">
              Don&apos;t have CRDD yet? Get CRDD →
            </Link>
          )}
          {state === "confirmed" && (
            <Link href={`/created?name=${encodeURIComponent(name || "Agent")}&chains=${encodeURIComponent(JSON.stringify(chains))}`}>
              <Pill className="w-full">Continue</Pill>
            </Link>
          )}
        </div>

        {state === "pending" && (
          <p className="mt-4 text-xs text-ink/60 dark:text-blue20/80">
            The account is created only after the payment is confirmed on-chain. No
            countdown — we wait for the chain, not the clock.
          </p>
        )}
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-ink/70 dark:text-blue20">{label}</dt>
      <dd className="font-mono text-ink dark:text-white">{value}</dd>
    </div>
  );
}

export default function PayPage() {
  return (
    <Suspense fallback={null}>
      <PayInner />
    </Suspense>
  );
}
