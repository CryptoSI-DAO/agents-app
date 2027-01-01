"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAccount, useChainId } from "wagmi";
import { sepolia } from "wagmi/chains";
import { agentAddressFromPubkey } from "@/lib/agentKey";
import { TREASURY_ADDRESS, type PermissionKey } from "@/lib/types";
import { Pill, Card } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";
import { saveAgents, loadAgents } from "@/lib/store";
import type { AgentWallet } from "@/lib/types";

type PayState = "loading" | "ready" | "signing" | "pending" | "confirmed" | "rejected";

// Live CRDD-per-ETH from the Arbitrum CRDD/WETH pool (the same quoter the
// /get-crdd widget uses). Used ONLY for the ETH-equivalent line — the fee
// itself is always the on-chain feeCrddAmount() read.
const CRDD_PER_ETH_ARB = 26_060_000;

function PayInner() {
  const params = useSearchParams();
  const { address: payerAddress, isConnected } = useAccount();
  const chainId = useChainId();
  const runtime = params.get("runtime") ?? "hermes";
  const pubkey = params.get("key") ?? "";
  const net = params.get("net") === "mainnet" ? "mainnet" : "testnet";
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
      return { everything: false, daos: false, defi: false, trading: true, flush: false };
    }
  }, [params]);

  const [state, setState] = useState<PayState>("loading");
  const [setupError, setSetupError] = useState<string | null>(null);
  const [feeRaw, setFeeRaw] = useState<bigint | null>(null); // 18-dec CRDD, live from FeeRouter
  const [crddBalance, setCrddBalance] = useState<bigint | null>(null);
  const [txHash, setTxHash] = useState<string>("");
  const [safeAddress, setSafeAddress] = useState<string>("");
  const [err, setErr] = useState<string>("");
  const [progress, setProgress] = useState<string>("");

  // Mode + live chain reads. There is NO demo fallback: if the deployment is
  // not onchain-configured this page refuses to take payments (was: silently
  // simulated a fake transaction).
  useEffect(() => {
    (async () => {
      try {
        const { MODE, CONTRACTS, onchainFeeCrdd, onchainCrddBalance } = await import(
          "@/lib/contracts"
        );
        if (MODE !== "onchain" || !CONTRACTS) {
          setSetupError(
            "This deployment is not configured for on-chain payments (NEXT_PUBLIC_AGENTS_MODE). The payment step is disabled."
          );
          setState("ready");
          return;
        }
        const fee = await onchainFeeCrdd();
        setFeeRaw(fee);
        if (payerAddress) {
          try {
            setCrddBalance(await onchainCrddBalance(payerAddress as `0x${string}`));
          } catch {}
        }
        setState("ready");
      } catch {
        setSetupError("Could not read the fee from the chain. The payment step is disabled.");
        setState("ready");
      }
    })();
  }, [payerAddress]);

  const feeCrdd = feeRaw !== null ? Number(feeRaw / 10n ** 12n) / 1e6 : null; // 18-dec -> display
  // ETH-equivalent line: the Arbitrum CRDD/WETH pool is a MAINNET market price.
  // In testnet mode (the only live mode) the fee is play-money on Sepolia —
  // quoting it against a mainnet pool rate implies real-money pricing, so the
  // line is swapped for an honest testnet note instead.
  const feeEth =
    net === "mainnet" && feeCrdd !== null
      ? (feeCrdd / CRDD_PER_ETH_ARB).toFixed(6)
      : null;
  const insufficient = feeRaw !== null && crddBalance !== null && crddBalance < feeRaw;
  // Carl's rule: the self-serve mint drip is only offered to wallets holding
  // under 1,500 testnet CRDD (covers "none") — a bootstrap, not a faucet.
  const canMint = crddBalance !== null && crddBalance < 1_500n * 10n ** 18n;
  // Carl's "Everything" toggle: real on-chain unrestricted mode — the module
  // skips (target, selector) allow-lists; caps widen to unlimited.
  const unrestricted = perms.everything === true;

  async function payOnchain() {
    setState("signing");
    try {
      const { MODE, onchainDeploySafeTx, onchainOnboardTxList, onchainWallet } = await import("@/lib/contracts");
      if (MODE !== "onchain") throw new Error("not in onchain mode");
      if (!agentAddress) throw new Error("Agent public key missing or invalid");
      const { w, from } = await onchainWallet();
      const c = await import("@/lib/contracts");
      const pub = (await import("viem")).createPublicClient({
        transport: (await import("viem")).http("https://ethereum-sepolia-rpc.publicnode.com"),
      });

      // RESUME (device): reuse a Safe this guardian+agent pair already
      // deployed on this device — retries never deploy fresh, never
      // double-charge. A Safe that already paid registers for free.
      const RESUME_KEY = `csi-onboard-resume:${from}:${agentAddress}`;
      let safeAddr = null as `0x${string}` | null;
      let alreadyPaid = false;
      let h0 = "" as `0x${string}`;
      // Resume sources: explicit ?safe=0x… URL param first (recovery for
      // Safes deployed before resume keys existed), then device storage.
      const prior = params.get("safe") || (typeof window !== "undefined" ? window.localStorage.getItem(RESUME_KEY) : null);
      if (prior && /^0x[0-9a-fA-F]{40}$/.test(prior)) {
        const code = await pub.getBytecode({ address: prior as `0x${string}` });
        if (code && code !== "0x") {
          safeAddr = prior as `0x${string}`;
          alreadyPaid = (await c.onchainIsPaid(safeAddr)) as boolean;
          setProgress("1/4 · Reusing your previously deployed Safe…");
        }
      }
      if (!safeAddr) {
        setProgress("1/4 · Deploying the agent Safe…");
        // tx 0: deploy the agent Safe (agent key sole owner)
        const salt = BigInt(Date.now());
        const safeTx = onchainDeploySafeTx(agentAddress, salt);
        h0 = await w.sendTransaction({ account: from, ...safeTx });
        // Receipt MUST be waited on the same chain the tx was signed for
        // (Sepolia) — a mainnet RPC literal here never sees the hash and
        // hangs the payment flow after the user has already signed.
        const r0 = await pub.waitForTransactionReceipt({ hash: h0 });
        if (r0.status !== "success") throw new Error("Safe deployment reverted");
        // Derive the proxy by decoding ProxyCreation — NEVER "first log in
        // receipt". setup() in the same tx emits AddedOwner/etc. whose first
        // indexed topic is the FACTORY address — that got picked as the
        // "Safe" on 2027-01-01: fee paid for the wrong address, registration
        // never matched, and every retry re-deployed + re-charged. The loop.
        const { decodeEventLog } = await import("viem");
        // Safe v1.4.1 ProxyFactory: event ProxyCreation(address indexed singleton, address proxy)
        // — proxy is NON-indexed (in data); verified against Carl's receipt.
        const PROXY_CREATION_ABIS = [
          [
            { type: "event", name: "ProxyCreation", inputs: [{ name: "singleton", type: "address", indexed: true }, { name: "proxy", type: "address", indexed: false }] },
          ],
          [
            { type: "event", name: "ProxyCreation", inputs: [{ name: "proxy", type: "address", indexed: false }] },
          ],
        ] as const;
        const ZERO = "0x0000000000000000000000000000000000000000" as const;
        const FACTORY = (await c.onchainSafeFactory()).toLowerCase();
        for (const abi of PROXY_CREATION_ABIS) {
          for (const l of [...r0.logs].reverse()) {
            if (l.address.toLowerCase() !== FACTORY) continue;
            try {
              const ev = decodeEventLog({ abi, data: l.data, topics: l.topics as [`0x${string}`] });
              const p = (ev.args as { proxy?: `0x${string}` }).proxy;
              if (p && p.toLowerCase() !== ZERO) { safeAddr = p; break; }
            } catch { /* not this event shape */ }
          }
          if (safeAddr) break;
        }
        if (!safeAddr) {
          throw new Error("Could not read the deployed Safe address — stopped BEFORE any payment. Nothing was charged.");
        }
        window.localStorage.setItem(RESUME_KEY, safeAddr);
      }
      setProgress(
        alreadyPaid
          ? "2/4 · Fee already settled for this Safe — skipping payment (no double charge)…"
          : "1/4 · Agent Safe deployed — proceeding to the fee…"
      );

      let txs: { to: `0x${string}`; value: bigint; data: `0x${string}` }[];
      if (alreadyPaid) {
        setProgress("2/4 · Fee already settled for this Safe — skipping payment (no double charge)…");
        txs = c.onchainRegisterOnlyTxList({
          safe: safeAddr,
          name: name || "Agent",
          mandateURI: "ipfs://pending",
          agentKey: agentAddress,
          sessionExpiry: unrestricted ? 2n ** 64n - 1n : BigInt(Date.now() + 90 * 86400000) * 1_000_000n,
          perTxCapWei: unrestricted ? 2n ** 256n - 1n : 500_000_000_000_000_000n,
          dailyCapWei: unrestricted ? 2n ** 256n - 1n : 500_000_000_000_000_000n,
          unrestricted,
        });
      } else {
        setProgress("2/4 · Approving the CRDD fee…");
        const amount = await c.onchainFeeCrdd();
        const crdd = await c.onchainCrddToken();
        const bal = await c.onchainCrddBalance(from);
        if (bal < amount) {
          throw new Error(
            `Guardian wallet needs ${(Number(amount) / 1e18).toLocaleString()} CRDD — has ${(Number(bal) / 1e18).toLocaleString()}. Tap "Mint testnet CRDD" first.`
          );
        }
        txs = c.onchainOnboardTxList({
          safe: safeAddr,
          crdd,
          amount,
          name: name || "Agent",
          mandateURI: "ipfs://pending",
          agentKey: agentAddress,
          sessionExpiry: unrestricted ? 2n ** 64n - 1n : BigInt(Date.now() + 90 * 86400000) * 1_000_000n,
          perTxCapWei: unrestricted ? 2n ** 256n - 1n : 500_000_000_000_000_000n,
          dailyCapWei: unrestricted ? 2n ** 256n - 1n : 500_000_000_000_000_000n,
          unrestricted,
        });
      }
      const hashes: string[] = [];
      const labels = alreadyPaid
        ? ["3/4 · Registering the agent — no payment involved"]
        : ["2/4 · Approving the CRDD fee", "3/4 · Paying the 1,414 CRDD fee", "4/4 · Registering the agent (last step!)"];
      let i = 0;
      for (const t of txs) {
        setProgress(labels[i] ?? labels[labels.length - 1]);
        const h = await w.sendTransaction({ account: from, to: t.to, data: t.data, value: t.value });
        const r = await pub.waitForTransactionReceipt({ hash: h });
        if (r.status !== "success") throw new Error("Transaction reverted on-chain");
        hashes.push(h);
        i++;
      }
      setTxHash(hashes[hashes.length - 1] ?? h0);
      setSafeAddress(safeAddr);
      // The dashboard reads the local roster — record the real on-chain agent.
      const now = Date.now();
      const agent: AgentWallet = {
        name: name || "Agent",
        address: safeAddr,
        runtime,
        chain: chains[0] ?? "Ethereum",
        chains,
        status: "Active",
        permissions: perms,
        dailyCap: 0.5, // ETH/day mirror of the module default (500_000_000_000_000_000 wei)
        sessionExpiresAt: now + 90 * 86400000,
        createdAt: now,
        balances: { crdd: 0, eth: 0, usdc: 0 },
        actions: [
          { ts: now, label: "Safe deployed on-chain", status: "Confirmed" },
          { ts: now, label: "Onboarding fee paid", status: "Confirmed" },
          { ts: now, label: `Networks allowed: ${chains.join(", ")}`, status: "Confirmed" },
        ],
      };
      saveAgents([...loadAgents(), agent]);
      setState("confirmed");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Wallet rejected or chain error");
      // Progress survives an error — the guardian sees exactly how far the
      // flow got (and whether a fee already landed) before retrying.
      setState("rejected");
    }
  }

  const chainOk = isConnected && chainId === sepolia.id;

  // Self-serve testnet CRDD: TestCrdd's mint() is permissionless — it's
  // play-money with no value, so guardians mint what onboarding needs.
  // Gated on the wallet being connected to Sepolia (a tx signed on the
  // wrong chain would just revert on that chain and never confirm here).
  const [mintState, setMintState] = useState<"idle" | "signing" | "pending" | "done" | "failed">("idle");

  async function mintTestCrdd() {
    setMintState("signing");
    try {
      const { onchainWallet, onchainCrddToken, onchainCrddBalance } = await import("@/lib/contracts");
      const { w, from } = await onchainWallet();
      const crdd = await onchainCrddToken();
      const data = (await import("viem")).encodeFunctionData({
        abi: [{
          name: "mint",
          type: "function",
          stateMutability: "nonpayable",
          inputs: [
            { name: "to", type: "address" },
            { name: "v", type: "uint256" },
          ],
          outputs: [],
        }] as const,
        functionName: "mint",
        args: [from, 2_000n * 10n ** 18n],
      });
      const h = await w.sendTransaction({ account: from, to: crdd, data });
      setMintState("pending");
      const pub = (await import("viem")).createPublicClient({
        transport: (await import("viem")).http("https://ethereum-sepolia-rpc.publicnode.com"),
      });
      const r = await pub.waitForTransactionReceipt({ hash: h });
      if (r.status !== "success") throw new Error("Mint reverted");
      setCrddBalance(await onchainCrddBalance(from));
      setMintState("done");
    } catch {
      setMintState("failed");
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href={`/new/options?runtime=${runtime}&key=${encodeURIComponent(pubkey)}`}
        className="text-sm font-semibold text-blue hover:underline dark:text-blue20"
      >
        ← Back
      </Link>
      <p className="mt-6 text-sm font-semibold text-ink/60 dark:text-blue20">
        Step 4 of 4 · <span className="capitalize">{net}</span>
      </p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Final stage
      </h1>

      <Card className="mt-8">
        {setupError ? (
          <>
            <p className="text-sm font-semibold text-ink dark:text-white">Payment unavailable</p>
            <div className="mt-3 rounded-xl border border-danger-light px-4 py-3 text-sm text-danger-light dark:border-danger-dark dark:text-danger-dark">
              {setupError}
            </div>
          </>
        ) : (
          <>
            <p className="text-sm font-semibold text-ink/60 dark:text-blue20">
              Onboarding fee — read live from the FeeRouter contract
            </p>
            {feeCrdd !== null ? (
              <div className="mt-2 space-y-1">
                <p className="font-mono text-lg font-bold text-ink dark:text-white">
                  {feeCrdd.toLocaleString(undefined, { maximumFractionDigits: 4 })} CRDD
                </p>
                {feeEth && (
                  <p className="text-xs text-ink/60 dark:text-blue20/80">
                    ≈ {feeEth} ETH at the live CRDD/ETH pool rate. The fee is whatever the
                    contract&apos;s <code className="font-mono">feeCrddAmount()</code> returns right
                    now — this page never invents a number.
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-2 font-mono text-sm text-ink/60 dark:text-blue20">Reading fee…</p>
            )}

            <div className="mt-6 border-t border-blue20 pt-4 dark:border-blue20/50">
              <p className="text-sm font-semibold text-ink dark:text-white">Invoice</p>
              <dl className="mt-3 space-y-2 text-sm">
                <Row label="Agent" value={name || "—"} />
                <Row label="Agent address (from pubkey)" value={agentAddress || "— invalid key —"} />
                <Row label="Allowed networks" value={chains.length ? chains.join(", ") : "—"} />
                <Row label="Model selection" value="Free" />
                <Row label="Everything (unrestricted)" value={perms.everything ? "Free" : "—"} />
                <Row label="DAOs" value={perms.daos ? "Free" : "—"} />
                <Row label="DeFi" value={perms.defi ? "Free" : "—"} />
                <Row label="Trading" value={perms.trading ? "Free" : "—"} />
                <Row
                  label="Onboarding fee"
                  value={feeCrdd !== null ? `${feeCrdd.toLocaleString(undefined, { maximumFractionDigits: 4 })} CRDD` : "…"}
                />
              </dl>
            </div>

            <div className="mt-6">
              <p className="text-xs font-semibold text-ink/60 dark:text-blue20">
                Treasury — payment goes to this address, shown in full
              </p>
              <FullAddress address={TREASURY_ADDRESS} className="mt-1 text-ink dark:text-blue20" />
            </div>
          </>
        )}

        <div className="mt-6 flex flex-col items-stretch gap-3">
          {state === "loading" && (
            <Pill disabled className="w-full">
              Reading the chain…
            </Pill>
          )}
          {state === "ready" && !setupError && (
            <>
              <Pill
                onClick={() => void payOnchain()}
                disabled={!agentAddress || !chainOk || insufficient || feeRaw === null}
                className="w-full"
              >
                {!agentAddress
                  ? "Invalid agent public key — go back to Step 2 (/new/key)"
                  : !isConnected
                  ? "Connect your guardian wallet to pay"
                  : chainId !== sepolia.id
                  ? `Switch wallet to ${sepolia.name} to pay`
                  : insufficient
                  ? `Insufficient CRDD — the fee is ${feeCrdd?.toLocaleString(undefined, { maximumFractionDigits: 0 }) ?? "…"}`
                  : "PAY — sign in your wallet"}
              </Pill>
              {insufficient && (
                net === "testnet" ? (
                  canMint ? (
                    <div className="rounded-xl border border-blue20 bg-blue10 p-3 dark:border-blue20/50 dark:bg-navy">
                      {chainOk ? (
                        <>
                          <Pill
                            onClick={() => void mintTestCrdd()}
                            disabled={mintState === "signing" || mintState === "pending"}
                            className="w-full"
                          >
                            {mintState === "signing"
                              ? "Confirm in wallet…"
                              : mintState === "pending"
                              ? "Minting…"
                              : mintState === "done"
                              ? "Minted ✓ — 2,000 added to your wallet"
                              : mintState === "failed"
                              ? "Mint failed — try again"
                              : "Mint 2,000 testnet CRDD"}
                          </Pill>
                          <p className="mt-2 text-xs text-ink/60 dark:text-blue20/80">
                            One drip of 2,000 play-money per wallet for balances under
                            1,500 — just gas. That covers the flat 1,414 onboarding fee
                            with change to spare.
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-ink/70 dark:text-blue20">
                          Connect your guardian wallet to {sepolia.name} first — then you
                          can mint testnet CRDD right here with one tap.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-blue20 bg-blue10 p-3 text-xs text-ink/70 dark:border-blue20/50 dark:bg-navy dark:text-blue20">
                      You hold {(Number((crddBalance ?? 0n) / 10n ** 12n) / 1e6).toLocaleString()} testnet
                      CRDD. The self-serve drip (2,000) is one-per-wallet for balances
                      under 1,500 and you&apos;ve used yours — ask in the DAO forum for
                      more testnet CRDD to cover the fee.
                    </div>
                  )
                ) : (
                  <a
                    href="/get-crdd"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center rounded-full border border-blue20 px-5 py-2.5 text-sm font-semibold text-blue transition-colors hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
                  >
                    GET CRDD ↗
                  </a>
                )
              )}
            </>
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
                {err || "Signature rejected or RPC error."}
                {progress && (
                  <div className="mt-2 font-mono text-xs opacity-80">{progress}</div>
                )}
              </div>
              <Pill onClick={() => setState("ready")} className="w-full">
                {progress?.includes("settled") ? "Retry registration — no new payment" : progress?.includes("2/4 · Paying") ? "Retry — fee already paid, will not charge again" : "Retry"}
              </Pill>
              {safeAddress && (
                <p className="text-center text-xs text-ink/60 dark:text-blue20/80">
                  Your Safe <span className="font-mono">{safeAddress.slice(0, 10)}…{safeAddress.slice(-6)}</span> is deployed and keeps its state — a retry reuses it.
                </p>
              )}
            </>
          )}
          {state === "confirmed" && (
            <Link href={`/created?name=${encodeURIComponent(name || "Agent")}&chains=${encodeURIComponent(JSON.stringify(chains))}`}>
              <Pill className="w-full">Continue</Pill>
            </Link>
          )}
        </div>

        {txHash && state === "confirmed" && (
          <div className="mt-4">
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">
              Agent Safe — deployed on-chain, shown in full
            </p>
            <FullAddress address={safeAddress} className="mt-1 text-ink dark:text-blue20" />
            <p className="mt-2 text-xs text-ink/60 dark:text-blue20/80">
              Last transaction:{" "}
              <a
                href={`https://sepolia.etherscan.io/tx/${txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-blue underline dark:text-blue20"
              >
                {txHash.slice(0, 18)}…{txHash.slice(-6)} ↗
              </a>
            </p>
          </div>
        )}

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
