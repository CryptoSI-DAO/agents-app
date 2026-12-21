"use client";

// Real CRDD buy widget — Uniswap V3 on Arbitrum One, ETH-in, one signature,
// no approvals (SwapRouter02 wraps ETH). Standalone-embeddable: <CrddSwapWidget />
// also served full-page at /get-crdd. Not live yet: testnet button for now.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount, useChainId, useWalletClient } from "wagmi";
import { arbitrum, sepolia } from "wagmi/chains";
import { parseEther, formatEther } from "viem";
import { Pill, Card } from "@/components/ui";
import {
  quoteCrddOut,
  crddBalanceOf,
  arbitrumEthBalance,
  SWAP_ROUTER_02,
  SWAP_ROUTER_ABI,
  CRDD_ARBITRUM,
  MAX_ETH_IN,
  WARN_ETH_IN,
  SLIPPAGE_NUMERATOR,
} from "@/lib/uniswap";

type Phase = "idle" | "signing" | "pending" | "done";

function short(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function CrddSwapWidget({ compact = false }: { compact?: boolean }) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { data: walletClient } = useWalletClient();

  const [ethIn, setEthIn] = useState("0.001");
  const [quote, setQuote] = useState<bigint | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [txHash, setTxHash] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [balances, setBalances] = useState<{ crdd: bigint; eth: bigint } | null>(null);
  const [network, setNetwork] = useState<"arbitrum" | "testnet">("arbitrum");

  const amountInWei = useMemo(() => {
    try {
      const v = parseEther(ethIn || "0");
      return v > 0n ? v : null;
    } catch {
      return null;
    }
  }, [ethIn]);

  const onArbitrum = chainId === arbitrum.id;

  const refresh = useCallback(async () => {
    if (!address) return;
    try {
      const [c, e] = await Promise.all([crddBalanceOf(address), arbitrumEthBalance(address)]);
      setBalances({ crdd: c, eth: e });
    } catch {}
  }, [address]);

  useEffect(() => {
    refresh();
  }, [refresh, txHash, phase]);

  // live quote (debounced)
  useEffect(() => {
    if (!amountInWei) {
      setQuote(null);
      return;
    }
    setQuoting(true);
    setQuoteErr(null);
    const t = setTimeout(async () => {
      try {
        setQuote(await quoteCrddOut(amountInWei));
      } catch {
        setQuote(null);
        setQuoteErr("Pool quote failed — try a smaller amount");
      } finally {
        setQuoting(false);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [amountInWei]);

  const overCap = !!amountInWei && amountInWei > parseEther(String(MAX_ETH_IN));
  const minOut = quote ? (quote * SLIPPAGE_NUMERATOR) / 100n : null;

  async function swap() {
    if (!walletClient || !address || !amountInWei || !minOut) return;
    setErr(null);
    setPhase("signing");
    try {
      const hash = await walletClient.sendTransaction({
        account: address,
        to: SWAP_ROUTER_02,
        value: amountInWei,
        data: (await import("viem")).encodeFunctionData({
          abi: SWAP_ROUTER_ABI,
          functionName: "exactInputSingle",
          args: [
            {
              tokenIn: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1" as `0x${string}`,
              tokenOut: CRDD_ARBITRUM,
              fee: 10000,
              recipient: address,
              deadline: BigInt(Math.floor(Date.now() / 1000) + 600),
              amountIn: amountInWei,
              amountOutMinimum: minOut,
              sqrtPriceLimitX96: 0n,
            },
          ],
        }),
      });
      setTxHash(hash);
      setPhase("pending");
      const { arbitrumPublic } = await import("@/lib/uniswap");
      const r = await arbitrumPublic.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error("Swap reverted on-chain");
      setPhase("done");
      refresh();
    } catch (e) {
      setPhase("idle");
      setErr(e instanceof Error ? e.message : "Wallet rejected or swap failed");
    }
  }

  const insufficientEth = !!balances && !!amountInWei && balances.eth < amountInWei;
  const ctaState = !isConnected
    ? "Connect your wallet"
    : !onArbitrum
    ? `Switch to ${arbitrum.name}`
    : overCap
    ? `Max ${MAX_ETH_IN} ETH per swap (thin pool)`
    : insufficientEth
    ? "Not enough ETH on Arbitrum"
    : !minOut
    ? "Enter an amount"
    : phase === "signing"
    ? "Confirm in wallet…"
    : phase === "pending"
    ? "Swapping on Arbitrum…"
    : "Swap ETH for CRDD";

  return (
    <Card className={compact ? "!p-4" : ""}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ink/60 dark:text-blue20">
          {network === "arbitrum" ? "Buy CRDD — live Uniswap price" : "Testnet faucet — Sepolia testCRDD"}
        </p>
        <NetworkSelector value={network} onChange={setNetwork} />
      </div>

      {network === "testnet" && <TestnetFaucetPanel />}
      {network === "arbitrum" && (
      <>

      {/* ETH in */}
      <label className="mt-4 block">
        <span className="text-xs font-semibold text-ink/60 dark:text-blue20">You pay (ETH)</span>
        <input
          value={ethIn}
          onChange={(e) => setEthIn(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          className="mt-1 w-full rounded-xl border border-blue20 bg-white px-4 py-3 font-mono text-lg font-bold text-ink outline-none focus:border-blue dark:bg-navypanel dark:text-white"
        />
      </label>

      {/* CRDD out (live quote) */}
      <div className="mt-3 rounded-xl border border-blue20 bg-blue10 px-4 py-3 dark:bg-navypanel">
        <p className="text-xs font-semibold text-ink/60 dark:text-blue20">You receive (quoted live)</p>
        <p className="mt-0.5 font-mono text-lg font-bold text-ink dark:text-white">
          {quoting ? "…" : quoteErr ? "—" : quote ? `${Number(formatEther(quote)).toLocaleString(undefined, { maximumFractionDigits: 0 })} CRDD` : "—"}
        </p>
        {quote && amountInWei && (
          <p className="mt-0.5 text-xs text-ink/60 dark:text-blue20">
            1 ETH ≈ {Number(formatEther((quote * parseEther("1")) / amountInWei)).toLocaleString(undefined, { maximumFractionDigits: 0 })} CRDD · min out {(Number(formatEther(minOut!)) / 1).toLocaleString(undefined, { maximumFractionDigits: 0 })} (2% guard)
          </p>
        )}
        {quoteErr && <p className="mt-0.5 text-xs text-danger-light dark:text-danger-dark">{quoteErr}</p>}
      </div>

      {overCap && (
        <p className="mt-2 text-xs text-danger-light dark:text-danger-dark">
          This pool is thin (~1.2 ETH depth). Max {MAX_ETH_IN} ETH per swap — bigger sizes wreck the price.
        </p>
      )}
      {!overCap && amountInWei && amountInWei > parseEther(String(WARN_ETH_IN)) && (
        <p className="mt-2 text-xs text-ink/60 dark:text-blue20">
          Large size for this pool — expect slippage on execution.
        </p>
      )}

      {/* balances */}
      {address && balances && (
        <p className="mt-3 text-xs text-ink/60 dark:text-blue20">
          {short(address)} · {Number(formatEther(balances.eth)).toFixed(4)} ETH ·{" "}
          <span className="font-semibold text-blue dark:text-blue20">
            {Number(formatEther(balances.crdd)).toLocaleString(undefined, { maximumFractionDigits: 0 })} CRDD
          </span>
        </p>
      )}

      {/* CTA */}
      <div className="mt-4">
        {phase === "done" && txHash ? (
          <div className="rounded-xl bg-blue10 px-4 py-3 text-sm text-ink dark:bg-navy dark:text-blue20">
            Swapped — CRDD is in your wallet on Arbitrum.{" "}
            <a
              href={`https://arbiscan.io/tx/${txHash}`}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-blue underline dark:text-blue20"
            >
              View on Arbiscan ↗
            </a>
          </div>
        ) : (
          <Pill
            onClick={swap}
            disabled={
              phase === "signing" ||
              phase === "pending" ||
              !isConnected ||
              !onArbitrum ||
              overCap ||
              insufficientEth ||
              !minOut
            }
            className="w-full"
          >
            {ctaState}
          </Pill>
        )}
        {err && <p className="mt-2 text-xs text-danger-light dark:text-danger-dark">{err}</p>}
      </div>

      <p className="mt-3 text-xs text-ink/60 dark:text-blue20/80">
        Swaps route through the official Uniswap V3 CRDD/WETH pool (1% tier) on Arbitrum One.
        Price is quoted live from the pool; execution guarded by min-out.{" "}
        <a
          href="https://app.uniswap.org/swap?chain=arbitrum&inputCurrency=NATIVE&outputCurrency=0x239f89d0a2484f548a43d40244823623f3732a8b"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          Prefer full Uniswap? ↗
        </a>
      </p>
      </>
      )}
    </Card>
  );
}

/** Header network dropdown — Arbitrum One (default) hides testnet behind it. */
function NetworkSelector({
  value,
  onChange,
}: {
  value: "arbitrum" | "testnet";
  onChange: (v: "arbitrum" | "testnet") => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full bg-blue10 px-2.5 py-1 text-[11px] font-bold text-blue transition-colors hover:bg-blue10/70 dark:bg-navypanel dark:text-blue20 dark:hover:bg-navypanel-hover"
      >
        {value === "arbitrum" ? "Arbitrum One" : "Sepolia Testnet"}
        <span aria-hidden className={`inline-block transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-xl border border-blue20 bg-white shadow-lg dark:bg-navypanel"
        >
          {(
            [
              { id: "arbitrum", label: "Arbitrum One", hint: "Uniswap — real CRDD" },
              { id: "testnet", label: "Sepolia Testnet", hint: "faucet — testCRDD" },
            ] as const
          ).map((opt) => (
            <li key={opt.id} role="option" aria-selected={value === opt.id}>
              <button
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={`flex w-full flex-col items-start px-3 py-2 text-left text-xs font-semibold transition-colors ${
                  value === opt.id
                    ? "bg-blue10 text-blue dark:bg-navypanel-hover dark:text-blue20"
                    : "text-ink hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel-hover"
                }`}
              >
                {opt.label}
                <span className="text-[10px] font-normal text-ink/60 dark:text-blue20/70">{opt.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Testnet mode body — faucet-style panel (balance read + mint request). */
function TestnetFaucetPanel() {
  const { address } = useAccount();
  const chainId = useChainId();
  const onSepolia = chainId === sepolia.id;
  const [bal, setBal] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!address || !onSepolia) return setBal(null);
      try {
        const { onchainCrddBalance } = await import("@/lib/contracts");
        setBal(Number(formatEther(await onchainCrddBalance(address))).toLocaleString(undefined, { maximumFractionDigits: 0 }) + " testCRDD");
      } catch {}
    })();
  }, [address, onSepolia, state]);

  async function requestTokens() {
    if (!address) return;
    setState("sending");
    setErrMsg(null);
    try {
      const r = await fetch("https://api.adfete.cryptosidao.org/crdd-faucet/mint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });
      if (!r.ok) {
        const b = await r.json().catch(() => ({}));
        throw new Error(b.error ?? `faucet returned ${r.status}`);
      }
      setState("sent");
    } catch (e) {
      setState("error");
      setErrMsg(e instanceof Error ? e.message : "faucet request failed");
    }
  }

  return (
    <div className="mt-4">
      <div className="rounded-xl border border-blue20 bg-blue10 px-4 py-4 dark:bg-navypanel">
        <p className="text-sm font-semibold text-ink dark:text-white">
          Testnet CRDD, straight to your wallet
        </p>
        <p className="mt-1 text-xs text-ink/70 dark:text-blue20">
          Mints <span className="font-mono font-semibold">2,000 testCRDD</span> on Sepolia —
          exactly one agent-creation fee. No signature needed; just your address.
        </p>

        {address && bal && (
          <p className="mt-2 text-xs text-ink/60 dark:text-blue20">
            {address.slice(0, 6)}…{address.slice(-4)} holds <span className="font-semibold text-blue dark:text-blue20">{bal}</span>
          </p>
        )}

        <div className="mt-3">
          {!address ? (
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">Connect your wallet to receive testCRDD.</p>
          ) : !onSepolia ? (
            <p className="text-xs font-semibold text-ink/60 dark:text-blue20">Switch your wallet to Sepolia to receive testCRDD.</p>
          ) : state === "sent" ? (
            <p className="text-sm font-semibold text-blue dark:text-blue20">
              Sent ✓ — 2,000 testCRDD are on their way. Check your wallet.
            </p>
          ) : state === "sending" ? (
            <Pill disabled>Minting…</Pill>
          ) : (
            <Pill onClick={requestTokens}>Get testnet tokens</Pill>
          )}
          {state === "error" && (
            <p className="mt-2 text-xs text-danger-light dark:text-danger-dark">{errMsg} — try again.</p>
          )}
        </div>
      </div>
    </div>
  );
}

/** Testnet faucet strip — Sepolia stand-in CRDD while the buy path is Arbitrum-only. */
export function TestnetFaucetStrip() {
  const { address } = useAccount();
  const chainId = useChainId();
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  async function getTestnetCrdd() {
    if (!address) return;
    setState("sending");
    try {
      const r = await fetch("https://api.adfete.cryptosidao.org/crdd-faucet/mint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address }),
      });
      if (!r.ok) throw new Error(await r.text());
      setState("sent");
    } catch {
      setState("idle");
    }
  }

  return (
    <div className="rounded-xl border border-blue20 bg-blue10 px-4 py-3 text-sm text-ink dark:bg-navypanel dark:text-blue20">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <strong>Testing on Sepolia?</strong> Get testnet CRDD (testCRDD) sent straight to your
          wallet.
        </p>
        <Pill variant="outline" onClick={getTestnetCrdd} disabled={state !== "idle" || !address}>
          {state === "idle" ? "Get testnet tokens" : state === "sending" ? "Sending…" : "Sent ✓"}
        </Pill>
      </div>
      {!address && <p className="mt-1 text-xs opacity-70">Connect your wallet first.</p>}
    </div>
  );
}
