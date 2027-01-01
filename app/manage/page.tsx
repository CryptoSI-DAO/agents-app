"use client";

import { useEffect } from "react";
import { loadAgents } from "@/lib/store";

export default function ManageRedirect() {
  useEffect(() => {
    (async () => {
      const list = loadAgents();
      if (list.length > 0) {
        window.location.replace(`/agents/${list[0].address}`);
        return;
      }
      // No local records: ask the Registry (source of truth) before sending
      // the guardian to the wizard — a registered agent must never be
      // invisible just because this device has no localStorage yet.
      try {
        const { onchainRoster } = await import("@/lib/contracts");
        const roster = await onchainRoster();
        if (roster.length > 0) {
          window.location.replace(`/agents/${roster[0].safe}`);
          return;
        }
      } catch {
        /* offchain-configured or RPC hiccup → wizard is the honest fallback */
      }
      window.location.replace("/new");
    })();
  }, []);
  return null;
}
