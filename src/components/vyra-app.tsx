"use client";

import { AGENT_CATEGORIES, MAX_AGENT_TXNS, TXN_SCHEMA, datasetFromAgent, unpackHandoff, type AgentTxn } from "@/lib/agent-bridge";
import { registerWebMcp, webMcpAvailable, type WebMcpTool } from "@/lib/webmcp";
import { ConnectAI } from "@/components/connect-ai";
import { buildProfile, completeMonths, months as allMonths, normalizeMerchant, parseStatementCsv, searchTransactions, summarize, averages, monthLabel } from "@/lib/finance/analytics";
import { fmtMoney } from "@/lib/finance/format";
import { buildSampleDataset } from "@/lib/finance/sample-data";
import type { Dataset } from "@/lib/finance/types";
import { library } from "@/lib/vi-library";
import { FinanceContext, ScreenContext, type FinanceCtx, type ScreenCtx } from "@/lib/vi-library/context";
import { MonidReceipt } from "@/lib/vi-library/components";
import { splitFrames, type Frame, type MonidBlockedFrame, type MonidRunFrame, type MonidWalletFrame, type StepFrame } from "@/lib/monid-frames";
import { Renderer } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type ScreenEntry = {
  id: string;
  question: string;
  image?: string;
  program: string;
  /** Monid tool runs and wallet info streamed alongside the program. */
  frames?: Frame[];
  streaming: boolean;
  /** When the question was sent, and how long the answer took (ms). */
  started?: number;
  ms?: number;
  error?: string;
};

export const STARTERS = [
  { label: "Where did my money go?", icon: "🗺️", prompt: "Where did my money go last month?" },
  { label: "Can I afford a new iPhone?", icon: "📱", prompt: "Can I afford a new iPhone 18 Pro for $1,199? Maybe on 12 months at 0%?" },
  { label: "Which subscriptions to cancel?", icon: "🔁", prompt: "Which subscriptions should I cancel?" },
  {
    label: "Split last night's dinner",
    icon: "🧾",
    prompt:
      "Split this bill from Ramen Nakamura with Minh, Lan and Jordan: tonkotsu ramen 18.50, spicy miso ramen 19, shoyu ramen 17.50, vegan ramen 17, 2 gyoza 19, karaage 12, 2 Sapporo 19. Tax 8.875%, tip 18%.",
  },
  { label: "Plan my January budget", icon: "📒", prompt: "Plan my budget for January 2027" },
];

const LS = {
  get<T>(k: string): T | null {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : null;
    } catch {
      return null;
    }
  },
  set(k: string, v: unknown) {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage unavailable */
    }
  },
};

const q = (s: string) => JSON.stringify(s);

function homeProgram(ds: Dataset) {
  const money = (n: number) => fmtMoney(n, ds.currency, { cents: false });
  const sums = summarize(ds);
  const cur = sums.at(-1);
  const avg = averages(ds);
  const h = new Date().getHours();
  const hello = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  const name = ds.owner === "you" ? "" : `, ${ds.owner}`;
  const partial = cur && !completeMonths(ds).includes(cur.month);
  const lastFull = completeMonths(ds).at(-1);
  return `root = Screen(${q(`${hello}${name}`)}, [kpis, map, next], ${q(
    cur ? `Here's ${monthLabel(cur.month, "long")}${partial ? " so far" : ""}. Ask anything, or tap a card.` : "Ask anything about your money.",
  )})
kpis = Kpis([Kpi("Balance", ${q(money(ds.balance))}, ${q(`${ds.txns.length} transactions`)}, "neutral"), Kpi(${q(`Spent in ${cur ? monthLabel(cur.month) : "month"}`)}, ${q(money(cur?.spend ?? 0))}, ${q(`income ${money(cur?.income ?? 0)}`)}, "neutral"), Kpi("Spare cash / mo", ${q(money(avg.free))}, ${q(`avg ${avg.basis.map((m) => monthLabel(m)).join("–")}`)}, ${q(avg.free >= 0 ? "good" : "bad")})])
map = SpendingMap(${q(cur?.month ?? lastFull ?? "")})
next = NextSteps([${STARTERS.map((s) => `Step(${q(s.label)}, ${q(s.prompt)})`).join(", ")}])`;
}

async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function VyraApp() {
  const [ds, setDs] = useState<Dataset>(() => {
    const up = LS.get<Dataset>("vyra:dataset");
    return up?.txns?.length ? up : buildSampleDataset();
  });
  // The dataset as of the last change, readable before React re-renders (agents call tools back to back).
  const dsRef = useRef(ds);
  const commitDs = useCallback((next: Dataset) => {
    dsRef.current = next;
    setDs(next);
  }, []);
  const [screens, setScreens] = useState<ScreenEntry[]>([]);
  const [current, setCurrent] = useState<string>("home");
  const [input, setInput] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [mode, setMode] = useState<"demo" | "live" | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [savedBudget, setSavedBudget] = useState<Record<string, number> | null>(() => LS.get("vyra:budget"));
  const [railOpen, setRailOpen] = useState(false);
  const [sortable, setSortable] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  /** A question that arrived with an "Open in Vyra" link, asked once the data is in place. */
  const [pendingAsk, setPendingAsk] = useState<string | null>(null);
  const [webMcpTools, setWebMcpTools] = useState<string[] | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((m) => (m === msg ? null : m)), 2600);
  }, []);

  const updateDs = useCallback((next: Dataset) => {
    commitDs(next);
    if (next.source !== "sample") LS.set("vyra:dataset", next);
  }, [commitDs]);

  const ctx: FinanceCtx = useMemo(
    () => ({
      ds,
      savedBudget,
      saveBudget: (plan) => {
        setSavedBudget(plan);
        LS.set("vyra:budget", plan);
      },
      toast,
      recategorize: (merchant, category) =>
        updateDs({
          ...ds,
          txns: ds.txns.map((t) => (t.amount < 0 && normalizeMerchant(t.merchant) === merchant ? { ...t, category, catSource: "monid" as const } : t)),
        }),
    }),
    [ds, savedBudget, toast, updateDs],
  );

  // Is the Monid merchant lookup configured on the server?
  useEffect(() => {
    fetch("/api/categorize")
      .then((r) => r.json())
      .then((j) => setSortable(!!j?.enabled))
      .catch(() => setSortable(false));
  }, []);

  /** Spending merchants the keyword rules couldn't place, biggest first. */
  const unknown = useMemo(() => {
    const map = new Map<string, { name: string; sample: string; total: number; count: number }>();
    for (const t of ds.txns) {
      // Skip merchants a lookup already tried, so a second tap doesn't pay for the same search again.
      if (t.category !== "Other" || t.amount >= 0 || t.catSource === "monid") continue;
      const name = normalizeMerchant(t.merchant);
      const m = map.get(name) ?? { name, sample: t.merchant, total: 0, count: 0 };
      m.total += -t.amount;
      m.count += 1;
      map.set(name, m);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [ds]);

  const home = useMemo(() => homeProgram(ds), [ds]);
  const active = screens.find((s) => s.id === current);
  const busy = screens.some((s) => s.streaming);

  const send = useCallback(
    async (question: string, img?: string | null) => {
      const text = question.trim();
      if (!text || busy) return;
      const id = `s${Date.now()}`;
      const started = Date.now();
      const entry: ScreenEntry = { id, question: text, image: img ?? undefined, program: "", streaming: true, started };
      const history = screens
        .filter((s) => s.program && !s.error)
        .slice(-5)
        .flatMap((s) => [
          { role: "user" as const, content: s.question },
          { role: "assistant" as const, content: s.program },
        ]);
      setScreens((list) => [...list, entry]);
      setCurrent(id);
      setInput("");
      setImage(null);
      setRailOpen(false);
      mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });

      const update = (patch: Partial<ScreenEntry>) =>
        setScreens((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));

      const ac = new AbortController();
      abortRef.current = ac;
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ac.signal,
          body: JSON.stringify({
            messages: [...history, { role: "user", content: text, image: img ?? undefined }],
            data: { profile: buildProfile(ds), txns: ds.txns, currency: ds.currency },
          }),
        });
        setMode(res.headers.get("x-vyra-mode") === "demo" ? "demo" : "live");
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => null);
          update({ streaming: false, error: j?.error?.message ?? `Request failed (${res.status})` });
          return;
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let acc = "";
        let last = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += dec.decode(value, { stream: true });
          const cut = acc.indexOf("\u0000");
          if (cut >= 0) {
            update({ ...splitFrames(acc.slice(0, cut)), streaming: false, error: acc.slice(cut + 1) });
            return;
          }
          const now = performance.now();
          if (now - last > 40) {
            last = now;
            update(splitFrames(acc));
          }
        }
        update({ ...splitFrames(acc), streaming: false, ms: Date.now() - started });
      } catch (e) {
        if ((e as Error).name === "AbortError") update({ streaming: false });
        else update({ streaming: false, error: (e as Error).message });
      } finally {
        abortRef.current = null;
      }
    },
    [busy, ds, screens],
  );

  const onAction = useCallback(
    (event: { type: string; humanFriendlyMessage?: string; params?: Record<string, unknown> }) => {
      if (event.type === "open_url" && typeof event.params?.url === "string") {
        window.open(event.params.url, "_blank", "noopener");
        return;
      }
      if (event.type === "continue_conversation" && event.humanFriendlyMessage) void send(event.humanFriendlyMessage);
    },
    [send],
  );

  const sortWithMonid = async () => {
    if (sorting || !unknown.length) return;
    setSorting(true);
    const started = Date.now();
    try {
      const res = await fetch("/api/categorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchants: unknown.slice(0, 12) }),
      });
      const j = (await res.json()) as {
        results?: { merchant: string; category: string; evidence: string; sourceUrl: string | null }[];
        frames?: Frame[];
        error?: { message?: string };
      };
      if (!res.ok || !j.results) throw new Error(j.error?.message ?? `Lookup failed (${res.status})`);
      const found = new Map(j.results.map((r) => [r.merchant, r]));
      const next = {
        ...ds,
        txns: ds.txns.map((t) => {
          // A merchant the lookup couldn't place stays unmarked, so the next tap tries it again.
          const hit = t.category === "Other" && t.amount < 0 ? found.get(normalizeMerchant(t.merchant)) : undefined;
          const r = hit && hit.category !== "Other" ? hit : undefined;
          return r ? { ...t, category: r.category, catSource: "monid" as const, catNote: r.evidence || undefined, catUrl: r.sourceUrl ?? undefined } : t;
        }),
      };
      updateDs(next);
      const sorted = j.results.filter((r) => r.category !== "Other");
      const moved = unknown.filter((u) => sorted.some((r) => r.merchant === u.name)).reduce((a, u) => a + u.total, 0);
      const id = `s${Date.now()}`;
      const program = `root = Screen(${q(`Sorted ${sorted.length} of ${Math.min(unknown.length, 12)} merchants`)}, [kpis, review, receipt, next], "Looked up with Monid web search. Change any category below.")
kpis = Kpis([Kpi("Sorted", ${q(String(sorted.length))}, ${q(`of ${Math.min(unknown.length, 12)} unknown`)}, "good"), Kpi("Moved out of Other", ${q(fmtMoney(moved, ds.currency, { cents: false }))}, null, "neutral"), Kpi("Still Other", ${q(String(unknown.length - sorted.length))}, null, "neutral")])
review = MerchantReview()
receipt = ToolReceipt()
next = NextSteps([Step("Where did my money go?", "Where did my money go last month?"), Step("Audit subscriptions", "Which subscriptions should I cancel?")])`;
      // The lookup isn't streamed, so its steps are rebuilt from the run frames for the "Answered in…" checklist.
      const ms = Date.now() - started;
      const frames = j.frames ?? [];
      const steps: StepFrame[] = frames
        .filter((f): f is MonidRunFrame => f.type === "monid_run")
        .map((r) => ({ type: "step", kind: "monid", label: `Running ${r.providerName ?? r.provider}`, detail: r.priceLabel, at: r.ms }));
      setScreens((list) => [
        ...list,
        { id, question: `Sort ${Math.min(unknown.length, 12)} unknown merchants with Monid`, program, frames: [...steps, ...frames], streaming: false, started, ms },
      ]);
      setCurrent(id);
      setRailOpen(false);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSorting(false);
    }
  };

  const onCsv = async (file: File) => {
    try {
      const text = await file.text();
      const cur = /₫|vnd|đ\b/i.test(text) ? "VND" : "USD";
      const next = parseStatementCsv(text, cur);
      commitDs(next);
      LS.set("vyra:dataset", next);
      setScreens([]);
      setCurrent("home");
      toast(`Loaded ${next.txns.length} transactions from ${file.name}`);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const resetSample = () => {
    LS.set("vyra:dataset", null);
    commitDs(buildSampleDataset());
    setScreens([]);
    setCurrent("home");
    toast("Back to the sample account");
  };

  /* ---------- AI assistants: "Open in Vyra" links and WebMCP ---------- */

  // A link from open_in_vyra carries the data (and maybe a question) in its #fragment.
  useEffect(() => {
    if (!window.location.hash.includes("vyra=")) return;
    const hash = window.location.hash;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    unpackHandoff(hash)
      .then((r) => {
        if (!r) return;
        if (r.ds) {
          const prev = LS.get<Dataset>("vyra:dataset");
          const replace =
            !prev?.txns?.length || window.confirm(`Replace the statement saved in this browser with ${r.ds.txns.length} transactions from your AI assistant?`);
          if (replace) {
            commitDs(r.ds);
            LS.set("vyra:dataset", r.ds);
            setScreens([]);
            setCurrent("home");
            toast(`Loaded ${r.ds.txns.length} transactions from your AI assistant`);
          }
        }
        if (r.question) setPendingAsk(r.question);
      })
      .catch((e) => toast(`This Vyra link couldn't be read: ${(e as Error).message}`));
  }, [toast, commitDs]);

  // Asked once, after the link's data has rendered (send reads the new dataset then).
  const askedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingAsk || busy || askedRef.current === pendingAsk) return;
    askedRef.current = pendingAsk;
    void send(pendingAsk);
  }, [pendingAsk, busy, send]);

  // WebMCP tools read the latest state through a ref, so they're registered once.
  const live = useRef({ screens, current, busy, send, updateDs });
  useEffect(() => {
    live.current = { screens, current, busy, send, updateDs };
  });

  useEffect(() => {
    if (!webMcpAvailable()) return;
    const stageText = () => (document.querySelector(".vy-stage") as HTMLElement | null)?.innerText.slice(0, 6000) ?? "";
    const tools: WebMcpTool[] = [
      {
        name: "get_finance_summary",
        description: "Read the account open in Vyra: balance, monthly income and spending by category, top merchants, subscriptions and averages.",
        inputSchema: { type: "object", properties: {} },
        annotations: { readOnlyHint: true },
        execute: async () => {
          const d = dsRef.current;
          return { account: d.source === "sample" ? "sample account (demo data)" : "the user's data", transactionCount: d.txns.length, profile: buildProfile(d) };
        },
      },
      {
        name: "search_transactions",
        description: "List transactions in the open account matching a merchant name, category, month (YYYY-MM) or minimum amount.",
        inputSchema: {
          type: "object",
          properties: {
            text: { type: "string" },
            category: { type: "string", enum: AGENT_CATEGORIES },
            month: { type: "string" },
            minAmount: { type: "number" },
            limit: { type: "number" },
          },
        },
        annotations: { readOnlyHint: true },
        execute: async (q) => searchTransactions(dsRef.current, q as Parameters<typeof searchTransactions>[1]),
      },
      {
        name: "add_transactions",
        description: `Add transactions to Vyra (kept only in this browser). They replace the sample account if it's still shown, or when replace is true; otherwise they're added to the user's data, skipping exact duplicates. Up to ${MAX_AGENT_TXNS}.`,
        inputSchema: {
          type: "object",
          properties: {
            transactions: { type: "array", items: TXN_SCHEMA, maxItems: MAX_AGENT_TXNS },
            replace: { type: "boolean", description: "Replace the current data instead of adding to it" },
            currency: { type: "string" },
            balance: { type: "number", description: "Current balance, if known" },
          },
          required: ["transactions"],
        },
        execute: async (input) => {
          const d = dsRef.current;
          const save = live.current.updateDs;
          const incoming = (Array.isArray(input.transactions) ? input.transactions : []) as AgentTxn[];
          const fresh = d.source === "sample" || input.replace === true;
          const key = (t: { date: string; description: string; amount: number | string }) => `${t.date}|${t.description.toLowerCase()}|${Number(t.amount).toFixed(2)}`;
          const existing: AgentTxn[] = fresh ? [] : d.txns.map((t) => ({ date: t.date, description: t.merchant, amount: t.amount, category: t.category }));
          const seen = new Set(existing.map(key));
          const added = incoming.filter((t) => t && typeof t.description === "string" && !seen.has(key(t)));
          const next = datasetFromAgent({
            transactions: [...existing, ...added],
            currency: typeof input.currency === "string" ? input.currency : fresh ? undefined : d.currency,
            owner: fresh ? undefined : d.owner,
            balance: typeof input.balance === "number" ? input.balance : fresh ? undefined : d.balance + added.reduce((a, t) => a + (Number(t.amount) || 0), 0),
          });
          save(next);
          setScreens([]);
          setCurrent("home");
          return { added: added.length, skippedDuplicates: incoming.length - added.length, replaced: fresh, transactionCount: next.txns.length };
        },
      },
      {
        name: "ask_vyra",
        description:
          "Ask Vyra a money question about the open account. Vyra draws an interactive screen for the user (spending map, affordability check, subscription audit, bill split, budget…) and this returns the screen's text once it's done.",
        inputSchema: { type: "object", properties: { question: { type: "string" } }, required: ["question"] },
        execute: async (input) => {
          const q = String(input.question ?? "").trim();
          if (!q) throw new Error("question is empty");
          if (live.current.busy) throw new Error("Vyra is still answering the previous question; try again in a moment.");
          await live.current.send(q);
          await new Promise((r) => setTimeout(r, 600));
          return stageText();
        },
      },
      {
        name: "list_screens",
        description: "List the screens Vyra has drawn in this session, newest first, and which one is open.",
        inputSchema: { type: "object", properties: {} },
        annotations: { readOnlyHint: true },
        execute: async () => {
          const { screens: list, current: open } = live.current;
          return [{ id: "home", title: "Home", open: open === "home" }, ...[...list].reverse().map((s) => ({ id: s.id, title: titleOf(s), question: s.question, open: open === s.id }))];
        },
      },
      {
        name: "open_screen",
        description: "Show one of Vyra's screens (an id from list_screens, or \"home\") and return its text.",
        inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
        execute: async (input) => {
          const id = String(input.id ?? "");
          if (id !== "home" && !live.current.screens.some((s) => s.id === id)) throw new Error(`No screen with id ${id}`);
          setCurrent(id);
          await new Promise((r) => setTimeout(r, 400));
          return stageText();
        },
      },
    ];
    const off = registerWebMcp(tools);
    setWebMcpTools(tools.map((t) => t.name));
    return off;
  }, []);

  const cur = summarize(ds).at(-1);
  const spendPct = cur && cur.income ? Math.min(100, (cur.spend / cur.income) * 100) : 0;
  const span = allMonths(ds);

  return (
    <FinanceContext.Provider value={ctx}>
      <div className={`vy-app ${railOpen ? "rail-open" : ""}`}>
        <aside className="vy-rail">
          <div className="vy-brand">
            <div className="vy-logo">V</div>
            <div>
              <b>Vyra</b>
              <small>money, answered with screens</small>
            </div>
            <button type="button" className="vy-rail-close" onClick={() => setRailOpen(false)} aria-label="Close menu">×</button>
          </div>

          <div className="vy-account">
            <small>{ds.source === "sample" ? `Sample account · ${ds.owner}` : ds.source === "agent" ? "From your AI assistant" : "Your statement"}</small>
            <div className="vy-balance">{fmtMoney(ds.balance, ds.currency, { cents: false })}</div>
            {cur && (
              <>
                <div className="vy-meter"><i style={{ width: `${spendPct}%` }} /></div>
                <small>
                  {monthLabel(cur.month)}: {fmtMoney(cur.spend, ds.currency, { cents: false })} out · {fmtMoney(cur.income, ds.currency, { cents: false })} in
                </small>
              </>
            )}
            <small className="vy-span">{span.length ? `${monthLabel(span[0])} – ${monthLabel(span.at(-1)!)} · ${ds.txns.length} txns` : ""}</small>
            <div className="vy-account-btns">
              <button type="button" onClick={() => csvRef.current?.click()}>Upload CSV</button>
              {ds.source !== "sample" && <button type="button" onClick={resetSample}>Use sample</button>}
            </div>
            <div className="vy-account-btns">
              <button type="button" onClick={() => setConnectOpen(true)} title="Use Vyra from Claude, ChatGPT, Cursor or an agent in this browser">
                Connect an AI
              </button>
            </div>
            {sortable && unknown.length > 0 && (
              <div className="vy-account-btns">
                <button type="button" onClick={() => void sortWithMonid()} disabled={sorting || busy} title="Look up merchants the built-in rules couldn't place, using Monid web search">
                  {sorting ? "Looking up…" : `🔎 Sort ${unknown.length} unknown merchant${unknown.length > 1 ? "s" : ""} · Monid`}
                </button>
              </div>
            )}
            <input ref={csvRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => e.target.files?.[0] && onCsv(e.target.files[0])} />
          </div>

          <nav className="vy-history">
            <small>Screens</small>
            <button type="button" className={current === "home" ? "is-on" : ""} onClick={() => { setCurrent("home"); setRailOpen(false); }}>
              <span /> Home
            </button>
            {[...screens].reverse().map((s) => (
              <button key={s.id} type="button" className={current === s.id ? "is-on" : ""} onClick={() => { setCurrent(s.id); setRailOpen(false); }}>
                <span>{s.streaming ? <i className="vy-spin" /> : s.error ? "!" : null}</span>
                {titleOf(s)}
              </button>
            ))}
          </nav>

          <div className="vy-foot">
            {mode === "demo" && <span className="vy-badge">Demo mode</span>}
            {mode === "live" && <span className="vy-badge live">Live</span>}
            <a href="/docs" className="vy-guide">How to use Vyra</a>
            <span>Generative UI by <a href="https://www.openui.com" target="_blank" rel="noreferrer">OpenUI</a></span>
          </div>
        </aside>

        <main className="vy-main" ref={mainRef}>
          <div className="vy-topbar">
            <button type="button" className="vy-burger" onClick={() => setRailOpen(true)} aria-label="Open menu">☰</button>
            <form
              className="vy-ask"
              onSubmit={(e) => {
                e.preventDefault();
                void send(input || (image ? "Split this bill" : ""), image);
              }}
            >
              <button type="button" className="vy-attach" title="Attach a receipt photo" onClick={() => fileRef.current?.click()}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {image ? <img src={image} alt="" /> : "📷"}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={image ? "Who was there? e.g. split with Minh and Lan, 15% tip" : "Ask about your money — “can I afford…”, “where did it go…”, “split this…”"}
              />
              {busy ? (
                <button type="button" className="vy-send stop" onClick={() => abortRef.current?.abort()}>Stop</button>
              ) : (
                <button type="submit" className="vy-send" disabled={!input.trim() && !image}>Ask</button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setImage(await shrinkImage(f));
                  e.target.value = "";
                }}
              />
            </form>
          </div>

          <div className="vy-stage">
            {active && (
              <div className="vy-asked">
                <span>You asked</span> {active.question}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {active.image && <img src={active.image} alt="receipt" />}
              </div>
            )}
            {active?.error && (
              <div className="vy-error">
                <b>Couldn&apos;t build this screen.</b> {active.error}
                <button type="button" onClick={() => void send(active.question, active.image)}>Try again</button>
              </div>
            )}
            {active && <AgentSteps entry={active} />}
            <ScreenFrame key={current} frames={active?.frames}>
              <div className="vy-screen-wrap">
                <Renderer
                  response={active ? active.program : home}
                  library={library}
                  isStreaming={active?.streaming ?? false}
                  onAction={onAction}
                />
              </div>
              {/* The model is asked to place ToolReceipt() itself; show it anyway if it forgot. */}
              {active && !active.streaming && !/ToolReceipt\s*\(/.test(active.program) && active.frames?.some((f) => f.type !== "monid_wallet") && (
                <div className="vi-grid vy-receipt-fallback"><MonidReceipt /></div>
              )}
            </ScreenFrame>
          </div>
        </main>
        {toastMsg && <div className="vy-toast">{toastMsg}</div>}
        <ConnectAI open={connectOpen} onClose={() => setConnectOpen(false)} webMcpTools={webMcpTools} />
      </div>
    </FinanceContext.Provider>
  );
}

/** Holds one screen's Monid runs and the store price picked in PriceCompare. */
function ScreenFrame({ frames, children }: { frames?: Frame[]; children: ReactNode }) {
  const [picked, pick] = useState<ScreenCtx["picked"]>(null);
  const value = useMemo<ScreenCtx>(() => {
    const list = frames ?? [];
    return {
      runs: list.filter((f): f is MonidRunFrame => f.type === "monid_run"),
      blocked: list.filter((f): f is MonidBlockedFrame => f.type === "monid_blocked"),
      wallet: list.filter((f): f is MonidWalletFrame => f.type === "monid_wallet").at(-1) ?? null,
      picked,
      pick,
    };
  }, [frames, picked]);
  return <ScreenContext.Provider value={value}>{children}</ScreenContext.Provider>;
}

function titleOf(s: ScreenEntry) {
  const m = s.program.match(/root\s*=\s*Screen\(\s*"((?:[^"\\]|\\.)*)"/);
  return m ? m[1] : s.question.length > 38 ? `${s.question.slice(0, 36)}…` : s.question;
}

type StepRow = { label: string; detail?: string; kind: "data" | "monid" | "draw"; state: "done" | "running" | "pending" | "failed" };

/**
 * What the agent is doing, as a checklist instead of a spinner: one line per tool call
 * ("Running Mock Shopping, $0.003/call"), then "Drawing your screen". When the answer is
 * done it folds into one line that can be opened again.
 */
function AgentSteps({ entry }: { entry: ScreenEntry }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!entry.streaming) return;
    const t = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(t);
  }, [entry.streaming]);

  const frames = entry.frames ?? [];
  const steps = frames.filter((f): f is StepFrame => f.type === "step");
  const blocked = frames.filter((f): f is MonidBlockedFrame => f.type === "monid_blocked");
  const paid = frames.filter((f) => f.type === "monid_run").length;
  const drawing = /root\s*=/.test(entry.program);
  // Demo replays and finished answers with no tool calls need no checklist.
  if (!entry.streaming && !steps.length && !blocked.length) return null;

  const rows: StepRow[] = [
    { label: "Reading your question and account", kind: "data", state: steps.length || drawing || !entry.streaming ? "done" : "running" },
    ...steps.map((s, i): StepRow => ({
      label: s.label,
      detail: s.detail,
      kind: s.kind,
      state: i < steps.length - 1 || drawing || !entry.streaming ? "done" : "running",
    })),
    ...blocked.map((b): StepRow => ({ label: `Skipped ${b.provider}`, detail: b.reason, kind: "monid", state: "failed" })),
    { label: "Drawing your screen", kind: "draw", state: !entry.streaming ? "done" : drawing ? "running" : "pending" },
  ];
  const secs = (((entry.streaming ? now : (entry.started ?? now) + (entry.ms ?? 0)) - (entry.started ?? now)) / 1000).toFixed(1);
  const list = (
    <ol className="vy-steps">
      {rows.map((r, i) => (
        <li key={i} className={`is-${r.state} k-${r.kind}`}>
          <span className="vy-step-mark" aria-hidden>{r.state === "done" ? "✓" : r.state === "failed" ? "!" : r.state === "running" ? <i className="vy-spin" /> : null}</span>
          <span className="vy-step-label">{r.label}</span>
          {r.detail && <span className="vy-step-detail">{r.detail}</span>}
          {r.kind === "monid" && <span className="vy-step-tag">Monid</span>}
        </li>
      ))}
    </ol>
  );
  if (entry.streaming) {
    return (
      <section className="vy-agent" aria-live="polite" aria-label="What Vyra is doing">
        <div className="vy-agent-head">Working on it <span>{secs}s</span></div>
        {list}
      </section>
    );
  }
  const n = steps.length;
  return (
    <details className="vy-agent done">
      <summary>
        Answered in {secs}s with {n} tool call{n === 1 ? "" : "s"}
        {paid ? `, ${paid} paid through Monid` : ""}
      </summary>
      {list}
    </details>
  );
}
