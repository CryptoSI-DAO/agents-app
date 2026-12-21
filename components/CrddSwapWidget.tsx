"use client";

// Real CRDD buy widget — Uniswap V3 on Arbitrum One, ETH-in, one signature,
// no approvals needed: V1 Smart Router wraps attached ETH natively. Standalone-embeddable: <CrddSwapWidget />
// also served full-page at /get-crdd. Not live yet: testnet button for now.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount, useChainId, useSwitchChain, useWalletClient } from "wagmi";
import { arbitrum, sepolia } from "wagmi/chains";
import { parseEther, formatEther } from "viem";
import { Pill, Card } from "@/components/ui";
import {
  quoteCrddOut,
  quoteEthOut,
  crddBalanceOf,
  arbitrumEthBalance,
  SWAP_ROUTER_V1,
  SWAP_ROUTER_ABI,
  CRDD_ARBITRUM,
  MAX_ETH_IN,
  WARN_ETH_IN,
  MIN_ETH_WEI,
  SLIPPAGE_NUMERATOR,
} from "@/lib/uniswap";

type Phase = "idle" | "signing" | "pending" | "done";

function short(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

/** Format ETH amounts with enough precision for tiny swaps (10 CRDD ≈ 4e-7 ETH). */
function fmtEth(wei: bigint): string {
  const n = Number(formatEther(wei));
  if (n === 0) return "0";
  // up to 12 dp, trailing zeros trimmed; scientific notation guarded via toFixed
  return n >= 0.001
    ? n.toLocaleString(undefined, { maximumFractionDigits: 6 })
    : n.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
}

export function CrddSwapWidget({ compact = false }: { compact?: boolean }) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const { data: walletClient } = useWalletClient();

  // Two-way quoting: the field the user typed into drives the calculation;
  // the other field displays the computed result.
  const [ethIn, setEthIn] = useState("0.001");
  const [crddIn, setCrddIn] = useState("");
  const [activeField, setActiveField] = useState<"eth" | "crdd">("eth");
  const [quoteCrdd, setQuoteCrdd] = useState<bigint | null>(null); // CRDD out for ETH in
  const [quoteEth, setQuoteEth] = useState<bigint | null>(null); // ETH out for CRDD in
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

  // live quote (debounced) — direction depends on which field the user typed in
  useEffect(() => {
    const t = setTimeout(async () => {
      if (activeField === "eth") {
        if (!amountInWei) {
          setQuoteCrdd(null);
          setQuoting(false);
          return;
        }
        setQuoting(true);
        setQuoteErr(null);
        try {
          const out = await quoteCrddOut(amountInWei);
          setQuoteCrdd(out);
          setQuoteEth(null);
          setCrddIn(Math.round(Number(formatEther(out))).toString()); // whole CRDD in the field
        } catch {
          setQuoteCrdd(null);
          setQuoteErr("Pool quote failed — try a smaller amount");
        } finally {
          setQuoting(false);
        }
      } else {
        let crddVal: bigint | null = null;
        try {
          crddVal = parseEther(crddIn || "0");
        } catch {}
        if (!crddVal || crddVal <= 0n) {
          setQuoteEth(null);
          setQuoting(false);
          return;
        }
        setQuoting(true);
        setQuoteErr(null);
        try {
          const out = await quoteEthOut(crddVal);
          setQuoteEth(out);
          setQuoteCrdd(null);
          // 12dp via fmtEth — this string is also the executed ETH amount
          setEthIn(fmtEth(out));
        } catch {
          setQuoteEth(null);
          setQuoteErr("Pool quote failed — try a smaller amount");
        } finally {
          setQuoting(false);
        }
      }
    }, 400);
    return () => clearTimeout(t);
    // crddIn/ethIn intentionally excluded: effect reads the latest via activeField switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeField, activeField === "eth" ? amountInWei : crddIn]);

  // The swap always executes ETH-in (ETH is what's attached to the tx).
  const activeQuote = activeField === "eth" ? quoteCrdd : quoteEth;
  const executedEthIn =
    activeField === "eth"
      ? amountInWei
      : (() => {
          try {
            const v = parseEther(ethIn || "0");
            return v > 0n ? v : null;
          } catch {
            return null;
          }
        })();
  const overCap = !!executedEthIn && executedEthIn > parseEther(String(MAX_ETH_IN));
  const belowMin = !!executedEthIn && executedEthIn < MIN_ETH_WEI;
  // Min-out guard: ETH-mode guards on the quoted CRDD; CRDD-mode guards on the
  // exact CRDD amount the user asked for (execution is still ETH-in).
  const crddTargetWei = (() => {
    try {
      const v = parseEther(crddIn || "0");
      return v > 0n ? v : null;
    } catch {
      return null;
    }
  })();
  const minOutBase = activeField === "eth" ? quoteCrdd : crddTargetWei;
  const minOut = minOutBase ? (minOutBase * SLIPPAGE_NUMERATOR) / 100n : null;

  async function swap() {
    if (!walletClient || !address || !executedEthIn || !minOut) return;
    setErr(null);
    setPhase("signing");
    try {
      const hash = await walletClient.sendTransaction({
        account: address,
        to: SWAP_ROUTER_V1,
        value: executedEthIn,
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
              amountIn: executedEthIn,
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

  const insufficientEth =
    !!balances && !!executedEthIn && balances.eth < executedEthIn;
  const wrongChainCta = !isConnected
    ? null
    : !onArbitrum
    ? "switch"
    : null;
  const ctaState = !isConnected
    ? "Connect your wallet"
    : wrongChainCta === "switch"
    ? `Switch to ${arbitrum.name}`
    : overCap
    ? `Max ${MAX_ETH_IN} ETH per swap (thin pool)`
    : belowMin
    ? "Below minimum viable spend (0.0000005 ETH+)"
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

      {/* ETH in — editable both ways */}
      <label className="mt-4 block">
        <span className="text-xs font-semibold text-ink/60 dark:text-blue20">You pay (ETH)</span>
        <input
          value={ethIn}
          onChange={(e) => {
            setActiveField("eth");
            setEthIn(e.target.value.replace(/[^0-9.]/g, ""));
          }}
          onFocus={() => setActiveField("eth")}
          inputMode="decimal"
          placeholder="0.0"
          className="mt-1 w-full rounded-xl border border-blue20 bg-white px-4 py-3 font-mono text-lg font-bold text-ink outline-none focus:border-blue dark:bg-navypanel dark:text-white"
        />
      </label>

      {/* CRDD — editable both ways */}
      <label className="mt-3 block">
        <span className="text-xs font-semibold text-ink/60 dark:text-blue20">
          You receive (CRDD) — type to buy an exact amount
        </span>
        <input
          value={crddIn}
          onChange={(e) => {
            setActiveField("crdd");
            setCrddIn(e.target.value.replace(/[^0-9.]/g, ""));
          }}
          onFocus={() => setActiveField("crdd")}
          inputMode="decimal"
          placeholder="0.0"
          className="mt-1 w-full rounded-xl border border-blue20 bg-white px-4 py-3 font-mono text-lg font-bold text-ink outline-none focus:border-blue dark:bg-navypanel dark:text-white"
        />
      </label>

      {/* Live quote box */}
      <div className="mt-3 rounded-xl border border-blue20 bg-blue10 px-4 py-3 dark:bg-navypanel">
        <p className="text-xs font-semibold text-ink/60 dark:text-blue20">
          {activeField === "crdd" ? "Cost (quoted live)" : "You receive (quoted live)"}
        </p>
        <p className="mt-0.5 font-mono text-lg font-bold text-ink dark:text-white">
          {quoting
            ? "…"
            : quoteErr
            ? "—"
            : activeQuote
            ? `${fmtEth(activeQuote)} ${activeField === "crdd" ? "ETH" : "CRDD"}`
            : "—"}
        </p>
        {minOut && (
          <p className="mt-0.5 text-xs text-ink/60 dark:text-blue20">
            min out {Number(formatEther(minOut)).toLocaleString(undefined, { maximumFractionDigits: 0 })} CRDD (2% guard)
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
            onClick={() => {
              if (wrongChainCta === "switch") {
                switchChain({ chainId: arbitrum.id });
                return;
              }
              swap();
            }}
            disabled={
              phase === "signing" ||
              phase === "pending" ||
              !isConnected ||
              overCap ||
              belowMin ||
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
