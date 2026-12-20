"use client";

import { useAccount, useChainId, useDisconnect, useBalance } from "wagmi";
import { sepolia } from "wagmi/chains";

function short(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

export function ConnectButton() {
  const { address, isConnected, connector } = useAccount();
  const chainId = useChainId();
  const { disconnect } = useDisconnect();
  const { data: balance } = useBalance({ address });
  const chainOk = chainId === sepolia.id;

  if (!isConnected || !address) {
    return (
      <a
        href="/wallet-connect"
        className="rounded-full border border-blue20 px-4 py-2 text-sm font-semibold text-blue transition-colors hover:bg-blue10 dark:text-white dark:hover:bg-navypanel"
      >
        Connect
      </a>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span
        className="hidden items-center gap-2 rounded-full border border-blue20 px-4 py-2 text-sm font-semibold text-blue sm:inline-flex dark:text-white"
        title={`${connector?.name ?? "Wallet"}${balance ? ` · ${balance.formatted} ${balance.symbol}` : ""}`}
      >
        <span
          className={`inline-block h-2 w-2 rounded-full ${
            chainOk ? "bg-emerald-500" : "bg-amber-500"
          }`}
        />
        {short(address)}
      </span>
      <button
        onClick={() => disconnect()}
        className="rounded-full border border-blue20 px-3 py-2 text-xs font-semibold text-ink/60 transition-colors hover:bg-blue10 dark:text-blue20 dark:hover:bg-navypanel"
      >
        Disconnect
      </button>
    </div>
  );
}
