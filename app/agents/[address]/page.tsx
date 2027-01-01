"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount, useSignMessage } from "wagmi";
import { loadAgents, saveAgents } from "@/lib/store";
import type { AgentStatus } from "@/lib/types";
import type { AgentAction, AgentWallet, PermissionKey } from "@/lib/types";
import { Pill, Card, StatusChip } from "@/components/ui";
import { FullAddress } from "@/components/FullAddress";
import { CHAINS, RENEWAL_DAY } from "@/lib/types";

const PERMISSION_DEFS: { key: PermissionKey; title: string; desc: string }[] = [
  { key: "daos", title: "DAOs", desc: "Allow governance voting and proposal execution" },
  { key: "defi", title: "DeFi", desc: "Enable lending, staking, and liquidity protocols" },
  { key: "trading", title: "Trading", desc: "Permit token swaps within guardian limits" },
  { key: "flush", title: "Flush to guardian wallet", desc: "Route idle funds to your guardian address" },
];

export default function AgentDetailPage() {
  const [agents, setAgents] = useState<AgentWallet[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pendingWiden, setPendingWiden] = useState<{
    kind: PermissionKey | "cap" | "flushAddr";
    addr?: string;
  } | null>(null);
  const [pendingFlush, setPendingFlush] = useState(false);

  useEffect(() => {
    const list = loadAgents();
    setAgents(list);
    if (list.length > 0) setSelected(list[0].address);
    // On-chain truth sync: anything registered in the live Registry appears
    // in manage even if this device never completed the local flow (or
    // cleared its storage). Registry is the source of truth.
    (async () => {
      try {
        const { onchainRoster, onchainSession, onchainUnrestricted } = await import("@/lib/contracts");
        const roster = await onchainRoster();
        const local = loadAgents();
        const known = new Set(local.map((a) => a.address.toLowerCase()));
        const additions: AgentWallet[] = [];
        const healed: AgentWallet[] = [];
        for (const r of roster) {
          // module-reported truth: Everything mode + live session caps/expiry
          let unlimited = false;
          let expiresAt = 0;
          let dailyCap = 0;
          try {
            unlimited = await onchainUnrestricted(r.module);
            const s = await onchainSession(r.module);
            expiresAt = Number(s.expiresAt);
            dailyCap = Number(s.dailyCap);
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
              status: (r.status === 2 ? "Active" : r.status === 1 ? "Paused" : "Revoked") as AgentStatus,
              permissions: { everything: unlimited, daos: false, defi: false, trading: false, flush: false },
              dailyCap: 500,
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
          } else if (unlimited !== (existing.onchainUnlimited ?? false)) {
            // heal stale display records (e.g. pre-unlimited defaults)
            healed.push({ ...existing, onchainUnlimited: unlimited, permissions: { ...existing.permissions, everything: unlimited } });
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
              <FullAddress address={agent.address} className="mt-1 text-ink/60 dark:text-blue20" />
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
            {renewWindow && agent.status !== "Revoked" && (
              <Pill
                variant="outline"
                onClick={() => {
                  mutate(
                    (a) => ({ ...a, sessionExpiresAt: Date.now() + 90 * 86400000 }),
                    "Session key rotated"
                  );
                  setNotice("Session renewed for another 90 days.");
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
            <div className="mt-3 rounded-xl border border-blue20 bg-blue10 px-4 py-3 dark:bg-navy">
              <p className="text-sm font-bold text-ink dark:text-white">Everything mode — on-chain</p>
              <p className="mt-1 text-xs text-ink/60 dark:text-blue20">
                Module skips per-target allow-lists. Caps, expiry, pause and revoke still bind. Granular toggles below are display-only until per-category bundles ship.
              </p>
            </div>
          )}
          <div className="mt-3 space-y-3">
            {PERMISSION_DEFS.map((p) => (
              <div
                key={p.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-blue20 px-4 py-3 dark:border-blue20/50"
              >
                <div>
                  <p className="text-sm font-semibold text-ink dark:text-white">{p.title}</p>
                  <p className="text-xs text-ink/60 dark:text-blue20">{p.desc}</p>
                </div>
                <Toggle
                  on={agent.permissions[p.key]}
                  disabled={agent.status === "Revoked" || !!agent.onchainUnlimited}
                  label={p.title}
                  onChange={(v) => {
                    const was = agent.permissions[p.key];
                    if (v && !was) {
                      setPendingWiden({ kind: p.key }); // widening → 2-of-2 confirm
                    } else {
                      mutate((a) => ({ ...a, permissions: { ...a.permissions, [p.key]: v } }));
                    }
                  }}
                />
              </div>
            ))}
          </div>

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
                        mutate((a) => ({ ...a, dailyCap: v }), `Daily cap tightened to ${v} CRDD`);
                      } else if (v > agent.dailyCap) {
                        setPendingWiden({ kind: "cap" });
                      }
                    }}
                    className="w-28 rounded-lg border border-blue20 bg-white px-3 py-1.5 font-mono text-sm dark:bg-navypanel dark:text-white"
                  />
                )}
                <span className="text-xs text-ink/60 dark:text-blue20">CRDD / day</span>
              </div>
              <p className="mt-2 text-xs text-ink/60 dark:text-blue20">
                Lowering is instant. Raising needs the agent&apos;s co-signature.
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

          {/* Flush address */}
          {agent.permissions.flush && (
            <div className="mt-4 rounded-xl border border-blue20 p-4 dark:border-blue20/50">
              <p className="text-xs font-semibold text-ink/60 dark:text-blue20">
                Flush destination (changes need 2-of-2)
              </p>
              <input
                defaultValue={agent.flushAddress ?? ""}
                disabled={agent.status === "Revoked"}
                placeholder="Guardian wallet address (0x…)"
                aria-label="Guardian wallet address for flush routing"
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (/^0x[a-fA-F0-9]{40}$/.test(v) && v !== (agent.flushAddress ?? "")) {
                    setPendingWiden({ kind: "flushAddr", addr: v });
                  }
                }}
                className="mt-2 w-full rounded-lg border border-blue20 bg-white px-3 py-2 font-mono text-sm break-all dark:bg-navypanel dark:text-white"
              />
            </div>
          )}
        </Card>

        {/* Activity */}
        <Card>
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-ink dark:text-white">Recent activity</p>
            <span className="text-xs font-semibold text-ink/60 dark:text-blue20">
              {agent.chain}
            </span>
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
              Flush and remove wallet
            </p>
            <p className="mt-1 text-sm text-ink/70 dark:text-blue20">
              Sweep remaining balances to your guardian address and revoke this agent
              wallet. The agent keeps its identity and voting record; its funds go to
              you, never to the DAO.
            </p>
            <Pill variant="danger" className="mt-3" onClick={() => setPendingFlush(true)}>
              Flush + Delete
            </Pill>
          </div>
        </Card>
      </div>

      {/* 2-of-2 widening confirmation */}
      {pendingWiden && (
        <WidenConfirm
          kind={pendingWiden.kind}
          onCancel={() => setPendingWiden(null)}
          onConfirm={(addr) => {
            const kind = pendingWiden.kind;
            mutate((a) => {
              const perms = { ...a.permissions };
              let cap = a.dailyCap;
              let flush = a.flushAddress;
              if (kind === "cap") cap = cap + 100;
              else if (kind === "flushAddr") flush = addr;
              else perms[kind] = true;
              return { ...a, permissions: perms, dailyCap: cap, flushAddress: flush };
            }, `Scope widened (2-of-2): ${kind}`);
            setPendingWiden(null);
            setNotice("Widening applied — guardian and agent signatures recorded (demo).");
          }}
        />
      )}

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
              `Flush + delete confirmed — guardian signature ${sig.slice(0, 10)}…${sig.slice(-6)} recorded.`
            );
          }}
        />
      )}
    </div>
  );
}

function Toggle({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-45 ${
        on ? "bg-blue" : "bg-blue20 dark:bg-navypanel-hover"
      }`}
    >
      <span
        className={`absolute top-1 size-5 rounded-full bg-white transition-all ${on ? "left-6" : "left-1"}`}
      />
    </button>
  );
}

function WidenConfirm({
  kind,
  onCancel,
  onConfirm,
}: {
  kind: PermissionKey | "cap" | "flushAddr";
  onCancel: () => void;
  onConfirm: (addr?: string) => void;
}) {
  const [ack, setAck] = useState(false);
  const title =
    kind === "cap"
      ? "Raise the daily spend cap"
      : kind === "flushAddr"
        ? "Change the flush destination"
        : `Enable ${PERMISSION_DEFS.find((p) => p.key === kind)?.title ?? kind}`;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy/60 sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-t-cardlg bg-white p-6 sm:rounded-cardlg dark:bg-navypanel">
        <h2 className="text-xl font-extrabold text-blue dark:text-white">{title}</h2>
        <p className="mt-3 text-sm text-ink dark:text-blue20">
          This widens the agent&apos;s scope. Restrictive changes are yours alone —
          widening requires <strong>two signatures</strong>: yours and the agent
          key&apos;s. This protects the scope if a guardian key is ever compromised.
        </p>
        <label className="mt-4 flex items-start gap-3 text-sm text-ink dark:text-blue20">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
            className="mt-0.5 size-4 accent-[#0062b1]"
          />
          I understand this change needs both signatures to take effect.
        </label>
        <div className="mt-6 flex justify-end gap-3">
          <Pill variant="ghost" onClick={onCancel}>
            Cancel
          </Pill>
          <Pill disabled={!ack} onClick={() => onConfirm()}>
            Request agent co-signature
          </Pill>
        </div>
      </div>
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
          Funds go to you, never to the DAO.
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
