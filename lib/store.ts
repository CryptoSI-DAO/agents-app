"use client";

import type { AgentWallet } from "./types";

const AGENTS_KEY = "cryptosi-agents-roster";
const THEME_KEY = "cryptosi-agents-theme";

export function loadAgents(): AgentWallet[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(AGENTS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as AgentWallet[];
    // Migration: probation retired + Everything key added. Legacy records may
    // carry status "Probation" or a 4-key permissions object.
    return list.map((a) => ({
      ...a,
      status: ((a.status as string) === "Probation" ? "Active" : a.status) as AgentWallet["status"],
      permissions: {
        everything: a.permissions?.everything ?? false,
        daos: a.permissions?.daos ?? false,
        defi: a.permissions?.defi ?? false,
        trading: a.permissions?.trading ?? false,
        flush: a.permissions?.flush ?? false,
      },
    }));
  } catch {
    return [];
  }
}

export function saveAgents(list: AgentWallet[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AGENTS_KEY, JSON.stringify(list));
  } catch {
    // storage unavailable (private mode) — session-only fallback
  }
}

export function loadTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function saveTheme(t: "light" | "dark") {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_KEY, t);
  } catch {
    // ignore
  }
}
