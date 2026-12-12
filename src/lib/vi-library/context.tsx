"use client";

import { createContext, useContext } from "react";
import type { Dataset } from "../finance/types";
import { fmtMoney } from "../finance/format";

export type FinanceCtx = {
  ds: Dataset;
  /** Persisted per-user settings, e.g. a saved budget. */
  savedBudget: Record<string, number> | null;
  saveBudget: (plan: Record<string, number>) => void;
  toast: (msg: string) => void;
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
    };
  }
  return ctx;
}

export function useMoney() {
  const { ds } = useFinance();
  return (n: number, opts?: { cents?: boolean; sign?: boolean }) => fmtMoney(n, ds.currency, opts);
}
