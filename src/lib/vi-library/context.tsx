"use client";

import { createContext, useContext } from "react";
import type { Dataset } from "../finance/types";
import { fmtMoney } from "../finance/format";
import type { MonidBlockedFrame, MonidRunFrame, MonidWalletFrame } from "../monid-frames";

export type FinanceCtx = {
  ds: Dataset;
  /** Persisted per-user settings, e.g. a saved budget. */
  savedBudget: Record<string, number> | null;
  saveBudget: (plan: Record<string, number>) => void;
  toast: (msg: string) => void;
  /** Sets the category of every transaction from one merchant (as normalizeMerchant names it). */
  recategorize: (merchant: string, category: string) => void;
};

export const FinanceContext = createContext<FinanceCtx | null>(null);

export function useFinance(): FinanceCtx {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    // Rendering outside the app (e.g. spec generation) — return an empty account.
    return {
      ds: { owner: "you", currency: "USD", balance: 0, txns: [], source: "sample" },
      savedBudget: null,
      saveBudget: () => {},
      toast: () => {},
      recategorize: () => {},
    };
  }
  return ctx;
}

/** Per-screen state: Monid runs streamed with this screen, and a price picked in PriceCompare. */
export type ScreenCtx = {
  runs: MonidRunFrame[];
  wallet: MonidWalletFrame | null;
  blocked: MonidBlockedFrame[];
  picked: { store: string; price: number } | null;
  pick: (p: { store: string; price: number } | null) => void;
};

export const ScreenContext = createContext<ScreenCtx>({ runs: [], wallet: null, blocked: [], picked: null, pick: () => {} });

export const useScreen = () => useContext(ScreenContext);

export function useMoney() {
  const { ds } = useFinance();
  return (n: number, opts?: { cents?: boolean; sign?: boolean }) => fmtMoney(n, ds.currency, opts);
}
