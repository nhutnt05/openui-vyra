import { categorize, subscriptionKind } from "./categories";
import type { Dataset, MonthSummary, Subscription, Txn } from "./types";

export const monthOf = (date: string) => date.slice(0, 7);
const r2 = (n: number) => Math.round(n * 100) / 100;

export function monthLabel(month: string, style: "short" | "long" = "short") {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en-US", {
    month: style === "long" ? "long" : "short",
    ...(style === "long" ? { year: "numeric" } : {}),
  });
}

export function months(ds: Dataset): string[] {
  return [...new Set(ds.txns.map((t) => monthOf(t.date)))].sort();
}

export function lastDate(ds: Dataset) {
  return ds.txns.at(-1)?.date ?? new Date().toISOString().slice(0, 10);
}

/** Months that are fully covered (the last month is partial unless the data ends on its last day). */
export function completeMonths(ds: Dataset): string[] {
  const all = months(ds);
  const end = lastDate(ds);
  const [y, m, d] = end.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return d >= lastDay - 1 ? all : all.slice(0, -1);
}

export function summarize(ds: Dataset): MonthSummary[] {
  const map = new Map<string, MonthSummary>();
  for (const t of ds.txns) {
    const k = monthOf(t.date);
    const s = map.get(k) ?? { month: k, income: 0, spend: 0, byCategory: {} };
    if (t.amount > 0) s.income += t.amount;
    else {
      s.spend += -t.amount;
      s.byCategory[t.category] = (s.byCategory[t.category] ?? 0) + -t.amount;
    }
    map.set(k, s);
  }
  return [...map.values()]
    .sort((a, b) => (a.month < b.month ? -1 : 1))
    .map((s) => ({
      ...s,
      income: r2(s.income),
      spend: r2(s.spend),
      byCategory: Object.fromEntries(Object.entries(s.byCategory).map(([k, v]) => [k, r2(v)])),
    }));
}

/** Average monthly income/spend over the last up-to-3 complete months. */
export function averages(ds: Dataset) {
  const sums = summarize(ds);
  const complete = new Set(completeMonths(ds));
  const base = sums.filter((s) => complete.has(s.month)).slice(-3);
  const use = base.length ? base : sums;
  const n = Math.max(use.length, 1);
  const income = r2(use.reduce((a, s) => a + s.income, 0) / n);
  const spend = r2(use.reduce((a, s) => a + s.spend, 0) / n);
  return { income, spend, free: r2(income - spend), basis: use.map((s) => s.month) };
}

export function categorySeries(ds: Dataset, category: string): { month: string; amount: number }[] {
  return summarize(ds).map((s) => ({ month: s.month, amount: s.byCategory[category] ?? 0 }));
}

export function merchantsIn(ds: Dataset, month: string, category?: string) {
  const map = new Map<string, { name: string; amount: number; count: number }>();
  for (const t of ds.txns) {
    if (t.amount >= 0 || monthOf(t.date) !== month) continue;
    if (category && t.category !== category) continue;
    const name = normalizeMerchant(t.merchant);
    const m = map.get(name) ?? { name, amount: 0, count: 0 };
    m.amount += -t.amount;
    m.count += 1;
    map.set(name, m);
  }
  return [...map.values()].map((m) => ({ ...m, amount: r2(m.amount) })).sort((a, b) => b.amount - a.amount);
}

export function normalizeMerchant(m: string) {
  return m.replace(/\s*[·|#].*$/, "").replace(/\s+\d{3,}.*$/, "").trim();
}

/** Recurring charges: same merchant, similar amount, in 2+ different months. */
export function detectSubscriptions(ds: Dataset): Subscription[] {
  const groups = new Map<string, Txn[]>();
  for (const t of ds.txns) {
    if (t.amount >= 0 || ["Housing", "Utilities", "Groceries", "Dining", "Coffee", "Shopping"].includes(t.category)) continue;
    if (t.category === "Transport") continue;
    const k = normalizeMerchant(t.merchant).toLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  const out: Subscription[] = [];
  for (const list of groups.values()) {
    const ms = new Set(list.map((t) => monthOf(t.date)));
    if (ms.size < 2) continue;
    const amts = list.map((t) => -t.amount);
    const avg = amts.reduce((a, b) => a + b, 0) / amts.length;
    const spread = Math.max(...amts) - Math.min(...amts);
    if (spread > avg * 0.1 + 0.5) continue;
    if (list.length > ms.size * 1.5) continue; // more than ~1 per month = not a subscription
    const last = list.at(-1)!;
    const name = normalizeMerchant(last.merchant);
    out.push({
      name,
      amount: r2(-last.amount),
      category: last.category,
      kind: subscriptionKind(name),
      lastCharge: last.date,
      months: ms.size,
    });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

export function searchTransactions(
  ds: Dataset,
  q: { text?: string; category?: string; month?: string; minAmount?: number; limit?: number },
) {
  let rows = ds.txns;
  if (q.category) rows = rows.filter((t) => t.category.toLowerCase() === q.category!.toLowerCase());
  if (q.month) rows = rows.filter((t) => t.date.startsWith(q.month!));
  if (q.text) {
    const s = q.text.toLowerCase();
    rows = rows.filter((t) => t.merchant.toLowerCase().includes(s));
  }
  if (q.minAmount) rows = rows.filter((t) => Math.abs(t.amount) >= q.minAmount!);
  const total = r2(rows.reduce((a, t) => a + t.amount, 0));
  return {
    count: rows.length,
    total,
    rows: rows.slice(-(q.limit ?? 40)).reverse().map(({ date, merchant, amount, category }) => ({ date, merchant, amount, category })),
  };
}

/** A compact, model-friendly summary of the account. Sent with each question. */
export function buildProfile(ds: Dataset) {
  const sums = summarize(ds);
  const avg = averages(ds);
  const subs = detectSubscriptions(ds);
  const latest = sums.at(-1);
  const recent = sums.slice(-4);
  return {
    owner: ds.owner,
    currency: ds.currency,
    today: lastDate(ds),
    balance: ds.balance,
    monthlyAverages: avg,
    months: recent.map((s) => ({
      month: s.month,
      partial: s.month === latest?.month && !completeMonths(ds).includes(s.month),
      income: s.income,
      spend: s.spend,
      byCategory: s.byCategory,
    })),
    topMerchantsLatestFullMonth: (() => {
      const cm = completeMonths(ds).at(-1);
      return cm ? { month: cm, merchants: merchantsIn(ds, cm).slice(0, 8) } : null;
    })(),
    subscriptions: subs.map(({ name, amount, kind, months }) => ({ name, amount, kind, months })),
    subscriptionsMonthlyTotal: r2(subs.reduce((a, s) => a + s.amount, 0)),
  };
}

/* ---------- CSV upload ---------- */

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === sep && !q) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function parseAmount(s: string | undefined): number | null {
  if (!s) return null;
  let v = s.replace(/[^\d,.\-()]/g, "");
  const neg = /^\(.*\)$/.test(v) || /^-/.test(v) || /-$/.test(s.trim());
  v = v.replace(/[()\-]/g, "");
  if (!v) return null;
  // 1.234,56 → 1234.56 ; 1,234.56 → 1234.56 ; 1.250.000 → 1250000
  if (/,\d{1,2}$/.test(v)) v = v.replace(/\./g, "").replace(",", ".");
  else if (/\.\d{3}(\.|$)/.test(v) && !/\.\d{1,2}$/.test(v)) v = v.replace(/\./g, "");
  v = v.replace(/,/g, "");
  const n = Number(v);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

export function parseDate(s: string): string | null {
  const t = s.trim();
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const [, a, b] = m;
    let y = m[3];
    if (y.length === 2) y = `20${y}`;
    // Prefer D/M/Y when the first part can't be a month
    const day = Number(a) > 12 ? a : Number(b) > 12 ? b : a;
    const mon = day === a ? b : a;
    return `${y}-${mon.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function parseStatementCsv(text: string, currency = "USD"): Dataset {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error("The file has no rows.");
  const sep = [",", ";", "\t"].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const header = splitCsvLine(lines[0], sep).map((h) => h.toLowerCase());
  const find = (...keys: string[]) => header.findIndex((h) => keys.some((k) => h.includes(k)));
  const iDate = find("date", "ngày", "posted");
  const iDesc = find("description", "merchant", "payee", "details", "narrative", "name", "mô tả", "nội dung", "memo");
  const iAmt = find("amount", "số tiền", "value");
  const iDebit = find("debit", "withdrawal", "money out", "ghi nợ", "chi");
  const iCredit = find("credit", "deposit", "money in", "ghi có", "thu");
  const iBal = find("balance", "số dư");
  const iCat = find("category", "danh mục");
  if (iDate < 0 || iDesc < 0 || (iAmt < 0 && iDebit < 0 && iCredit < 0)) {
    throw new Error("Couldn't find date, description and amount columns.");
  }
  const txns: Txn[] = [];
  let lastBalance: number | null = null;
  for (const line of lines.slice(1)) {
    const c = splitCsvLine(line, sep);
    const date = parseDate(c[iDate] ?? "");
    if (!date) continue;
    let amount: number | null = null;
    if (iAmt >= 0) amount = parseAmount(c[iAmt]);
    if (amount === null || (iAmt < 0)) {
      const debit = parseAmount(c[iDebit]);
      const credit = parseAmount(c[iCredit]);
      if (debit || credit) amount = (credit ? Math.abs(credit) : 0) - (debit ? Math.abs(debit) : 0);
    }
    if (amount === null || amount === 0) continue;
    const merchant = (c[iDesc] ?? "Unknown").replace(/\s+/g, " ").slice(0, 60);
    const given = iCat >= 0 ? c[iCat] : "";
    const category = given && given.length < 24 ? given[0].toUpperCase() + given.slice(1) : categorize(merchant, amount);
    if (iBal >= 0) lastBalance = parseAmount(c[iBal]) ?? lastBalance;
    txns.push({ id: `u${txns.length}`, date, merchant, amount, category });
  }
  if (!txns.length) throw new Error("No transactions could be read.");
  txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const net = txns.reduce((a, t) => a + t.amount, 0);
  return {
    owner: "you",
    currency,
    balance: r2(lastBalance ?? Math.max(net, 0)),
    txns,
    source: "upload",
  };
}
