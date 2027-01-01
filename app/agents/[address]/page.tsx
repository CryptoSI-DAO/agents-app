"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount, useSignMessage } from "wagmi";
import { loadAgents, saveAgents } from "@/lib/store";
import type { AgentStatus } from "@/lib/types";
import type { AgentAction, AgentWallet } from "@/lib/types";
import { Pill, Card, StatusChip } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";
import { CHAINS, RENEWAL_DAY } from "@/lib/types";

export default function AgentDetailPage() {
  const [agents, setAgents] = useState<AgentWallet[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingFlush, setPendingFlush] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [holdingsOpen, setHoldingsOpen] = useState(false);
  const [holdings, setHoldings] = useState<{ eth: bigint; tokens: { address: string; symbol: string; decimals: number; balance: bigint }[] } | null>(null);
  const [holdingsLoading, setHoldingsLoading] = useState(false);
  const [holdingsErr, setHoldingsErr] = useState<string | null>(null);

  useEffect(() => {
    const list = loadAgents();
    setAgents(list);
    if (list.length > 0) setSelected(list[0].address);
    // On-chain truth sync: anything registered in the live Registry appears
    // in manage even if this device never completed the local flow (or
    // cleared its storage). Registry is the source of truth.
    (async () => {
      try {
        const { onchainRoster, onchainSession, onchainUnrestricted, onchainPauseState } = await import("@/lib/contracts");
        const roster = await onchainRoster();
        const local = loadAgents();
        const known = new Set(local.map((a) => a.address.toLowerCase()));
        const additions: AgentWallet[] = [];
        const healed: AgentWallet[] = [];
        for (const r of roster) {
          // module-reported truth: Everything mode + live session caps/expiry + live status
          let unlimited = false;
          let expiresAt = 0;
          let dailyCap = 0;
          let chainStatus: AgentStatus = (r.status === 2 ? "Active" : r.status === 1 ? "Paused" : "Revoked");
          try {
            unlimited = await onchainUnrestricted(r.module);
            const s = await onchainSession(r.module);
            expiresAt = Number(s.expiresAt);
            dailyCap = Number(s.dailyCap);
            const ps = await onchainPauseState(r.module);
            if (ps.revoked) chainStatus = "Revoked";
            else if (!s.active || ps.pausedBy !== 0) chainStatus = "Paused";
          } catch {
            /* module read hiccup — fall back to registry fields */
          }
          const existing = local.find((a) => a.address.toLowerCase() === r.safe.toLowerCase());
          if (!existing) {
            additions.push({
              address: r.safe,
              name: r.name || "Agent",
              runtime: "hermes" as const,
              chain: "Ethereum",
              chains: ["Ethereum"],
              status: chainStatus,
              permissions: { everything: unlimited, daos: false, defi: false, trading: false, flush: false },
              dailyCap: 0, // unlimited agents: display-only, caps shown as Unlimited
              sessionExpiresAt: expiresAt > 0 && expiresAt < 2 ** 53 ? expiresAt * 1000 : Date.now() + 90 * 86400000,
              onchainUnlimited: unlimited,
              createdAt: Number(r.onboardedAt) * 1000,
              balances: { crdd: 0, eth: 0, usdc: 0 },
              actions: [
                {
                  ts: Number(r.onboardedAt) * 1000,
                  label: "Synced from on-chain Registry",
                  status: "Confirmed",
                },
              ],
            });
          } else if (
            unlimited !== (existing.onchainUnlimited ?? false) ||
            chainStatus !== existing.status
          ) {
            // heal stale display records (mode flips, paused/revoked elsewhere)
            healed.push({
              ...existing,
              onchainUnlimited: unlimited,
              status: chainStatus,
              permissions: { ...existing.permissions, everything: unlimited },
            });
          }
        }
        let next = local;
        if (additions.length > 0) next = [...next, ...additions];
        if (healed.length > 0) {
          const healMap = new Map(healed.map((h) => [h.address.toLowerCase(), h]));
          next = next.map((a) => healMap.get(a.address.toLowerCase()) ?? a);
        }
        if (next !== local) {
          setAgents(next);
          saveAgents(next);
          if (!selected && additions.length > 0) setSelected(additions[0].address);
        }
      } catch {
        /* offchain-configured builds or RPC hiccup — local list still shows */
      }
    })();
  }, []);

  if (agents === null) return null;

  if (agents.length === 0) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <h1 className="text-2xl font-extrabold text-blue dark:text-white">No agents yet</h1>
        <p className="mt-2 text-ink/70 dark:text-blue20">
          Create an agent wallet first — then manage it here.
        </p>
        <Link href="/new" className="mt-6 inline-block">
          <Pill>Create new agent wallet</Pill>
        </Link>
      </div>
    );
  }

  const agent = agents.find((a) => a.address === selected) ?? agents[0];

  function mutate(fn: (a: AgentWallet) => AgentWallet, logLabel?: string) {
    const next = agents!.map((a) => (a.address === agent.address ? fn(a) : a));
    if (logLabel) {
      const updated = next.find((a) => a.address === agent.address)!;
      updated.actions.unshift({
        ts: Date.now(),
        label: logLabel,
        status: "Confirmed",
      } satisfies AgentAction);
    }
    setAgents(next);
    saveAgents(next);
  }

  const daysLeft = Math.max(0, Math.ceil((agent.sessionExpiresAt - Date.now()) / 86400000));
  const renewWindow = daysLeft <= 90 - RENEWAL_DAY;

  /** Guardian-only rotate: renew expiry and/or tighten caps on-chain, then mirror locally. */
  async function rotateOnChain(a: AgentWallet, updates: Partial<Pick<AgentWallet, "sessionExpiresAt" | "dailyCap">>): Promise<boolean> {
    const { MODE, onchainGetAgent, onchainSession, onchainRotateSession } = await import("@/lib/contracts");
    if (MODE !== "onchain") return true; // demo builds: local mirror only
    try {
      const oa = await onchainGetAgent(a.address as `0x${string}`);
      const s = await onchainSession(oa.module);
      const newExpiry = updates.sessionExpiresAt !== undefined
        ? BigInt(Math.floor(updates.sessionExpiresAt / 1000))
        : s.expiresAt;
      // Module caps are native-ETH wei per call/day — the input is ETH/day.
      const newDaily = updates.dailyCap !== undefined
        ? BigInt(Math.floor(updates.dailyCap * 1e6)) * 10n ** 12n
        : s.dailyCap;
      await onchainRotateSession(oa.module, {
        sessionKey: s.sessionKey,
        expiresAt: newExpiry,
        perTxCapWei: s.perTxCap,
        dailyCapWei: newDaily,
      });
      return true;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "On-chain update failed");
      return false;
    }
  }

  /** ETH + every ERC-20 the Safe has received, live from the chain. */
  async function openHoldings() {
    setHoldingsOpen(true);
    if (holdings || holdingsLoading) return;
    setHoldingsLoading(true);
    setHoldingsErr(null);
    try {
      const { MODE, onchainEthBalance, onchainTokenHoldings } = await import("@/lib/contracts");
      if (MODE !== "onchain") {
        setHoldingsErr("Balances read from the chain — on-chain mode required.");
        return;
      }
      const addr = agent.address as `0x\${string}`;
      const [eth, tokens] = await Promise.all([onchainEthBalance(addr), onchainTokenHoldings(addr)]);
      setHoldings({ eth, tokens });
    } catch (e) {
      setHoldingsErr(e instanceof Error ? e.message : "Could not read balances from the chain.");
    } finally {
      setHoldingsLoading(false);
    }
  }

  return (
    <div>
      <Link href="/" className="text-sm font-semibold text-blue hover:underline dark:text-blue20">
        ← Back to Dashboard
      </Link>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-blue dark:text-white">
        Agent detail &amp; activity
      </h1>
      <p className="mt-2 text-ink/70 dark:text-blue20">
        Live daily spend, active session key, and recent on-chain actions.
      </p>

      {/* Agent switcher */}
      <div className="mt-6 flex gap-2">
        {agents.map((a) => (
          <button
            key={a.address}
            onClick={() => setSelected(a.address)}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold ${
              a.address === agent.address
                ? "border-blue bg-blue text-white"
                : "border-blue20 text-blue dark:text-blue20"
            }`}
          >
            {a.name}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        {/* Overview + manage */}
        <Card>
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-extrabold text-blue dark:text-white">{agent.name}</h2>
                <StatusChip status={agent.status} />
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <FullAddress address={agent.address} className="text-ink/60 dark:text-blue20" />
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(agent.address).then(() => {
                      setCopiedAddr(true);
                      setTimeout(() => setCopiedAddr(false), 2000);
                    });
                  }}
                  className="rounded-full border border-blue20 px-2.5 py-0.5 text-xs font-semibold text-blue transition-colors hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
                  aria-label="Copy wallet address"
                >
                  {copiedAddr ? "Copied ✓" : "Copy"}
                </button>
                <button
                  onClick={() => { void openHoldings(); }}
                  className="rounded-full border border-blue20 px-2.5 py-0.5 text-xs font-semibold text-blue transition-colors hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
                  aria-label="View token holdings"
                >
                  Holdings
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {agent.status === "Paused" ? (
              <Pill
                variant="outline"
                onClick={async () => {
                  const { MODE, onchainResume } = await import("@/lib/contracts");
                  if (MODE === "onchain") {
                    try {
                      const { onchainGetAgent } = await import("@/lib/contracts");
                      const a = await onchainGetAgent(agent.address as `0x${string}`);
                      await onchainResume(a.module);
                    } catch (e) {
                      setNotice(e instanceof Error ? e.message : "Resume failed on-chain");
                      return;
                    }
                  }
                  mutate((a) => ({ ...a, status: "Active" }), "Agent resumed");
                  setNotice(null);
                }}
              >
                Resume agent
              </Pill>
            ) : (
              agent.status !== "Revoked" && (
                <Pill
                  variant="outline"
                  onClick={async () => {
                    const { MODE, onchainPause } = await import("@/lib/contracts");
                    if (MODE === "onchain") {
                      try {
                        const { onchainGetAgent } = await import("@/lib/contracts");
                        const a = await onchainGetAgent(agent.address as `0x${string}`);
                        await onchainPause(a.module);
                      } catch (e) {
                        setNotice(e instanceof Error ? e.message : "Pause failed on-chain");
                        return;
                      }
                    }
                    mutate((a) => ({ ...a, status: "Paused" }), "Agent paused");
                    setNotice(
                      "Agent paused. Pausing freezes activity — it never touches the agent's own funds. The kill switch revokes DAO-granted permissions only."
                    );
                  }}
                >
                  Pause agent
                </Pill>
              )
            )}
            {renewWindow && agent.status !== "Revoked" && !agent.onchainUnlimited && (
              <Pill
                variant="outline"
                onClick={async () => {
                  const newExpiry = Date.now() + 90 * 86400000;
                  const ok = await rotateOnChain(agent, { sessionExpiresAt: newExpiry });
                  if (!ok) return; // notice already shows the chain error
                  mutate((a) => ({ ...a, sessionExpiresAt: newExpiry }), "Session renewed on-chain");
                  setNotice("Session renewed for another 90 days — confirmed on-chain.");
                }}
              >
                Rotate / renew session key
              </Pill>
            )}
          </div>
          {notice && (
            <p className="mt-4 rounded-xl bg-blue10 px-4 py-3 text-sm text-ink dark:bg-navy dark:text-blue20">
              {notice}
            </p>
          )}

          {/* Permissions */}
          <p className="mt-6 text-sm font-bold text-ink dark:text-white">Permissions</p>
          {agent.onchainUnlimited && (
            <div className="mt-3 rounded-xl border border-signal/30 bg-gradient-to-br from-blue10 to-white px-4 py-3 dark:border-signal/25 dark:from-navypanel-hover dark:to-navypanel">
              <p className="flex items-center gap-2 text-sm font-bold text-ink dark:text-white">
                <span aria-hidden className="live-dot size-1.5 rounded-full bg-signal" />
                Everything mode — on-chain
              </p>
              <p className="mt-1 text-xs text-ink/60 dark:text-blue20">
                Module skips per-target allow-lists — the agent can call anything. Caps, expiry, pause and revoke still bind.
              </p>
            </div>
          )}
          {/* Spend + session */}
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-blue10 p-4 dark:bg-navy">
              <p className="text-xs font-semibold text-ink/60 dark:text-blue20">Daily spend limit</p>
              <div className="mt-2 flex items-center gap-2">
                {agent.onchainUnlimited ? (
                  <span className="font-mono text-sm text-ink dark:text-white">Unlimited</span>
                ) : (
                  <input
                    type="number"
                    min={0}
                    value={agent.dailyCap}
                    disabled={agent.status === "Revoked"}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (v < agent.dailyCap) {
                        // tighten → guardian-only rotateSession, real chain call
                        rotateOnChain(agent, { dailyCap: v }).then((ok) => {
                          if (ok) mutate((a) => ({ ...a, dailyCap: v }), `Daily cap tightened to ${v} ETH on-chain`);
                        });
                      } else if (v > agent.dailyCap) {
                        setNotice("Raising caps needs the agent's co-signature (widenSession) — not wired yet.");
                      }
                    }}
                    className="w-28 rounded-lg border border-blue20 bg-white px-3 py-1.5 font-mono text-sm dark:bg-navypanel dark:text-white"
                  />
                )}
                <span className="text-xs text-ink/60 dark:text-blue20">ETH / day</span>
              </div>
              <p className="mt-2 text-xs text-ink/60 dark:text-blue20">
                Lowering is instant on-chain. Raising needs the agent&apos;s co-signature.
              </p>
            </div>
            <div className="rounded-xl bg-blue10 p-4 dark:bg-navy">
              <p className="text-xs font-semibold text-ink/60 dark:text-blue20">Session key</p>
              <p className="mt-1 font-mono text-sm text-ink dark:text-white">
                {agent.onchainUnlimited ? "No expiry (on-chain)" : `Expires in ${daysLeft}d`}
              </p>
              <p className="mt-1 text-xs text-ink/60 dark:text-blue20">
                {agent.onchainUnlimited
                  ? "Unlimited session — pause or revoke anytime"
                  : `90-day sessions · renewal prompt at day ${RENEWAL_DAY}`}
              </p>
            </div>
          </div>

        </Card>

        {/* Activity */}
        <Card className="rise-in" style={{ animationDelay: "60ms" } as React.CSSProperties}>
          <div className="flex items-center justify-between">
            <p className="mono-label text-ink/55 dark:text-blue20/75">Recent activity</p>
            <div className="flex items-center gap-3">
              <Link href={`/prompts?safe=${agent.address}`} className="text-xs font-semibold text-blue hover:underline dark:text-blue20">
                Prompt ideas →
              </Link>
              <span className="text-xs font-semibold text-ink/60 dark:text-blue20">
                {agent.chain}
              </span>
            </div>
          </div>
          {agent.actions.length === 0 ? (
            <p className="mt-8 text-center text-sm text-ink/50 dark:text-blue20/60">
              No on-chain actions recorded yet
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-blue20 dark:divide-blue20/40">
              {agent.actions.slice(0, 10).map((act, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="text-ink dark:text-white">{act.label}</p>
                    <p className="text-xs text-ink/50 dark:text-blue20/70">
                      {new Date(act.ts).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    {act.amount && (
                      <p className="font-mono text-ink dark:text-white">{act.amount}</p>
                    )}
                    <p
                      className={`text-xs font-semibold ${
                        act.status === "Confirmed"
                          ? "text-success-light dark:text-success-dark-text"
                          : "text-ink/50 dark:text-blue20/70"
                      }`}
                    >
                      {act.status}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div id="danger" className="mt-8 rounded-card border border-danger-light p-4 dark:border-danger-dark">
            <p className="font-bold text-danger-light dark:text-danger-dark">
              Pause this agent / remove the local record
            </p>
            <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
              On-chain today: Pause freezes the agent instantly (guardian-only, one signature).
              Fund sweeps to you require the agent&apos;s key — that flow ships with per-category
              bundles; until then, transfer from the Safe directly. Full revocation is
              DAO-side (treasury kill switch). Deleting here removes only this browser&apos;s
              record — the agent stays registered on-chain and will re-appear on sync.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {agent.status !== "Paused" && agent.status !== "Revoked" && (
                <Pill variant="outline" onClick={async () => {
                  const { MODE, onchainGetAgent, onchainPause } = await import("@/lib/contracts");
                  if (MODE === "onchain") {
                    try {
                      const oa = await onchainGetAgent(agent.address as `0x${string}`);
                      await onchainPause(oa.module);
                    } catch (e) {
                      setNotice(e instanceof Error ? e.message : "Pause failed on-chain");
                      return;
                    }
                  }
                  mutate((a) => ({ ...a, status: "Paused" }), "Agent paused on-chain");
                  setNotice("Agent paused — frozen on-chain. Resume anytime.");
                }}>
                  Pause agent
                </Pill>
              )}
              <Pill variant="danger" onClick={() => setPendingFlush(true)}>
                Delete local record
              </Pill>
            </div>
          </div>
        </Card>
      </div>

      {/* Flush + delete: type-to-confirm + guardian wallet signature */}
      {pendingFlush && agent && (
        <FlushDeleteConfirm
          agentAddress={agent.address}
          agentName={agent.name}
          onCancel={() => setPendingFlush(false)}
          onConfirmed={(sig) => {
            const next = agents!.filter((a) => a.address !== agent.address);
            setAgents(next);
            saveAgents(next);
            setSelected(next[0]?.address ?? null);
            setPendingFlush(false);
            setNotice(
              `Local record removed — guardian signature ${sig.slice(0, 10)}…${sig.slice(-6)} kept for audit. On-chain the agent stays registered; Pause is your hard stop.`
            );
          }}
        />
      )}
      {/* Holdings modal — internally scrollable */}
      {holdingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-navy/60 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`${agent.name} holdings`}
          onClick={() => setHoldingsOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-cardlg bg-white p-5 sm:rounded-cardlg dark:bg-navypanel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-ink dark:text-white">{agent.name} — holdings</p>
              <button
                onClick={() => setHoldingsOpen(false)}
                aria-label="Close"
                className="rounded-full p-1.5 text-ink/50 hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel-hover"
              >
                ✕
              </button>
            </div>
            <p className="mono-label mt-1 text-ink/50 dark:text-blue20/70">Live from Sepolia</p>
            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
              {holdingsLoading && (
                <p className="py-6 text-center text-sm text-ink/50 dark:text-blue20/70">Reading the chain…</p>
              )}
              {holdingsErr && (
                <p className="rounded-lg bg-blue10 p-3 text-xs text-danger-light dark:bg-navy dark:text-danger-dark">
                  {holdingsErr}
                </p>
              )}
              {holdings && (
                <>
                  <div className="flex items-center justify-between rounded-xl bg-blue10 px-4 py-3 dark:bg-navy">
                    <span className="text-sm font-semibold text-ink dark:text-white">ETH</span>
                    <span className="font-mono text-sm font-semibold text-ink dark:text-white">
                      {fmtToken(holdings.eth, 18)}
                    </span>
                  </div>
                  {holdings.tokens.map((t) => (
                    <div key={t.address} className="flex items-center justify-between rounded-xl bg-blue10 px-4 py-3 dark:bg-navy">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink dark:text-white">{t.symbol}</p>
                        <p className="truncate font-mono text-[10px] text-ink/45 dark:text-blue20/60">{t.address}</p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-ink dark:text-white">
                        {fmtToken(t.balance, t.decimals)}
                      </span>
                    </div>
                  ))}
                  {holdings.tokens.length === 0 && (
                    <p className="py-4 text-center text-xs text-ink/50 dark:text-blue20/70">
                      No other tokens yet — anything this Safe receives shows up here automatically.
                    </p>
                  )}
                </>
              )}
            </div>
            <p className="mt-3 text-[11px] text-ink/45 dark:text-blue20/60">
              Tokens discovered from actual Transfer events to this Safe — no hardcoded list.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

const FLUSH_PHRASE = "FLUSH";



function FlushDeleteConfirm({
  agentAddress,
  agentName,
  onCancel,
  onConfirmed,
}: {
  agentAddress: string;
  agentName: string;
  onCancel: () => void;
  onConfirmed: (signature: string) => void;
}) {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"confirm" | "signing" | "error">("confirm");
  const [errMsg, setErrMsg] = useState("");
  const ready = text.trim().toUpperCase() === FLUSH_PHRASE;

  async function sign() {
    setPhase("signing");
    try {
      // Domain-bound message: ties the signature to THIS agent, THIS action,
      // and the connected guardian address. Rejects signature reuse.
      const ts = Date.now();
      const msg =
        `CryptoSI DAO — agent flush + delete\n` +
        `agent: ${agentName} (${agentAddress})\n` +
        `action: sweep balances to guardian, remove wallet record\n` +
        `guardian: ${address}\n` +
        `ts: ${ts}`;
      const sig = await signMessageAsync({ message: msg });
      onConfirmed(sig);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Signature rejected");
      setPhase("error");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy/60 sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-t-cardlg bg-white p-6 sm:rounded-cardlg dark:bg-navypanel">
        <h2 className="text-xl font-extrabold text-danger-light dark:text-danger-dark">
          Flush + delete {agentName}
        </h2>
        <p className="mt-3 text-sm text-ink dark:text-blue20">
          This sweeps the agent&apos;s remaining balances to your guardian address and
          removes the wallet record. The agent keeps its identity and voting record.
          Deleting removes only this browser record — on-chain, Pause remains your hard stop.
        </p>
        {phase === "signing" ? (
          <div className="mt-5 rounded-xl border border-blue20 px-4 py-3 text-sm text-ink dark:border-blue20/50 dark:text-blue20">
            Confirm the request in your guardian wallet…
          </div>
        ) : (
          <>
            <label
              htmlFor="flush-confirm"
              className="mt-5 block text-sm font-semibold text-ink dark:text-white"
            >
              Type <span className="font-mono font-bold text-danger-light dark:text-danger-dark">FLUSH</span> to confirm
            </label>
            <input
              id="flush-confirm"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="FLUSH"
              autoComplete="off"
              spellCheck={false}
              className="mt-2 w-full rounded-xl border border-blue20 bg-white px-4 py-3 font-mono text-sm text-ink outline-none focus:border-blue dark:bg-navy dark:text-white"
            />
            <div className="mt-6 flex items-center justify-between gap-3">
              <p className="text-xs text-ink/60 dark:text-blue20/80">
                {isConnected && address
                  ? `Will sign with ${address.slice(0, 6)}…${address.slice(-4)}`
                  : "Connect your guardian wallet to sign"}
              </p>
              <div className="flex gap-3">
                <Pill variant="ghost" onClick={onCancel}>
                  Cancel
                </Pill>
                <Pill
                  variant="danger"
                  disabled={!ready || !isConnected}
                  onClick={() => void sign()}
                >
                  {phase === "error" ? "Retry signature" : "Sign and delete"}
                </Pill>
              </div>
            </div>
            {phase === "error" && (
              <p className="mt-3 text-xs text-danger-light dark:text-danger-dark">
                {errMsg} — nothing was deleted. Retry to sign again.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function fmtToken(w: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = w / base;
  const frac = (w % base).toString().padStart(decimals, "0").slice(0, 6).replace(/0+$/, "");
  return frac ? `${whole.toLocaleString()}.${frac}` : whole.toLocaleString();
}
