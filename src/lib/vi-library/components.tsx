"use client";

import { defineComponent, useIsStreaming, useTriggerAction } from "@openuidev/react-lang";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import {
  averages,
  categorySeries,
  completeMonths,
  detectSubscriptions,
  lastDate,
  merchantsIn,
  monthLabel,
  normalizeMerchant,
  months as allMonths,
  summarize,
} from "../finance/analytics";
import { CATEGORIES, categoryMeta } from "../finance/categories";
import { fmtDate, fmtPct } from "../finance/format";
import { Bars, LineChart, Sparkline, squarify } from "./charts";
import { useFinance, useMoney, useScreen } from "./context";

/* eslint-disable @typescript-eslint/no-explicit-any */
type El<P> = { type: "element"; props: P } | null | undefined;
const propsOf = <P,>(list: unknown): P[] =>
  (Array.isArray(list) ? list : [])
    .filter((x): x is { type: "element"; props: P } => !!x && typeof x === "object" && (x as any).type === "element")
    .map((x) => x.props);
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : d);

/**
 * A number that runs to its new value (about 240ms) when the user changes something,
 * so they see what moved. No motion on first render or with reduced motion.
 */
function Rolled({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min((t - t0) / 240, 1);
      setShown(start + (value - start) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className="vi-rolled">{format(shown)}</span>;
}

function useAsk() {
  const trigger = useTriggerAction();
  const streaming = useIsStreaming();
  return (msg: string) => {
    if (!streaming) void trigger(msg);
  };
}

function resolveMonth(ds: ReturnType<typeof useFinance>["ds"], m: unknown): string {
  const ms = allMonths(ds);
  if (typeof m === "string" && ms.includes(m)) return m;
  return completeMonths(ds).at(-1) ?? ms.at(-1) ?? "";
}

/* ===================== Data-only children ===================== */

export const Kpi = defineComponent({
  name: "Kpi",
  description: "One headline number inside Kpis. value is preformatted text (\"$4,823\", \"+198%\"). tone colors it: good, bad or neutral.",
  props: z.object({
    label: z.string(),
    value: z.string(),
    note: z.string().optional(),
    tone: z.enum(["good", "bad", "neutral"]).optional(),
  }),
  component: () => null,
});

export const Suggest = defineComponent({
  name: "Suggest",
  description: "A subscription you recommend cancelling, inside SubscriptionAudit. name must match a subscription name from the data exactly.",
  props: z.object({ name: z.string(), reason: z.string() }),
  component: () => null,
});

export const Item = defineComponent({
  name: "Item",
  description: "One line of a receipt inside BillSplit. price is the line total before tax/tip, as a number.",
  props: z.object({ name: z.string(), price: z.number(), qty: z.number().optional() }),
  component: () => null,
});

export const Envelope = defineComponent({
  name: "Envelope",
  description: "One budget category inside BudgetPlanner. category should match a spending category from the data (e.g. \"Dining\"); \"Savings\" is allowed. planned is the monthly amount as a number.",
  props: z.object({ category: z.string(), planned: z.number() }),
  component: () => null,
});

export const Step = defineComponent({
  name: "Step",
  description: "A follow-up chip inside NextSteps. label is 2–5 words; prompt is the full question sent when tapped.",
  props: z.object({ label: z.string(), prompt: z.string() }),
  component: () => null,
});

/* ===================== Blocks ===================== */

export const Kpis = defineComponent({
  name: "Kpis",
  description: "A row of 2–4 headline numbers. Put it near the top of a screen.",
  props: z.object({ items: z.array(Kpi.ref) }),
  component: function KpisView({ props }) {
    const items = propsOf<{ label: string; value: string; note?: string; tone?: string }>(props.items);
    return (
      <div className="vi-kpis" style={{ ["--n" as any]: Math.max(items.length, 1) }}>
        {items.map((k, i) => (
          <div key={i} className={`vi-kpi tone-${k.tone ?? "neutral"}`}>
            <div className="vi-kpi-label">{k.label}</div>
            <div className="vi-kpi-value">{k.value}</div>
            {k.note && <div className="vi-kpi-note">{k.note}</div>}
          </div>
        ))}
      </div>
    );
  },
});

export const Insight = defineComponent({
  name: "Insight",
  description: "A short highlighted finding or recommendation: title ≤ 8 words, body 1–2 sentences with concrete numbers. tone: info (neutral), good (positive), warn (needs attention).",
  props: z.object({
    title: z.string(),
    body: z.string(),
    tone: z.enum(["info", "good", "warn"]).optional(),
  }),
  component: ({ props }) => (
    <div className={`vi-insight tone-${props.tone ?? "info"}`}>
      <div className="vi-insight-icon">{props.tone === "warn" ? "!" : props.tone === "good" ? "✓" : "i"}</div>
      <div>
        <div className="vi-insight-title">{props.title}</div>
        <div className="vi-insight-body">{props.body}</div>
      </div>
    </div>
  ),
});

export const NextSteps = defineComponent({
  name: "NextSteps",
  description: "2–4 tappable follow-up questions. End almost every screen with it.",
  props: z.object({ steps: z.array(Step.ref) }),
  component: function NextStepsView({ props }) {
    const ask = useAsk();
    const steps = propsOf<{ label: string; prompt: string }>(props.steps);
    return (
      <div className="vi-next">
        {steps.map((s, i) => (
          <button key={i} type="button" className="vi-chip" onClick={() => ask(s.prompt || s.label)}>
            {s.label}
          </button>
        ))}
      </div>
    );
  },
});

/* ---------- SpendingMap ---------- */

export const SpendingMap = defineComponent({
  name: "SpendingMap",
  description:
    "Interactive treemap of where money went in one month, drawn from the user's real transactions (you don't pass amounts). month is \"YYYY-MM\" (omit for the latest full month). focus pre-selects a category. The user can switch months and tap a category to see merchants and its trend.",
  props: z.object({ month: z.string().optional(), focus: z.string().optional() }),
  component: function SpendingMapView({ props }) {
    const { ds } = useFinance();
    const money = useMoney();
    const ask = useAsk();
    const ms = allMonths(ds);
    const [month, setMonth] = useState(() => resolveMonth(ds, props.month));
    useEffect(() => setMonth(resolveMonth(ds, props.month)), [props.month, ds]);
    const sums = useMemo(() => summarize(ds), [ds]);
    const cur = sums.find((s) => s.month === month);
    const prev = sums[sums.findIndex((s) => s.month === month) - 1];
    const cats = Object.entries(cur?.byCategory ?? {}).sort((a, b) => b[1] - a[1]);
    const [sel, setSel] = useState<string | null>(null);
    // Default to the category that grew the most since last month: usually the interesting one.
    const mover = prev
      ? cats.map(([k, v]) => [k, v - (prev.byCategory[k] ?? 0)] as const).sort((a, b) => b[1] - a[1])[0]?.[0]
      : undefined;
    const selected =
      sel ?? (typeof props.focus === "string" && cur?.byCategory[props.focus] ? props.focus : mover ?? cats[0]?.[0] ?? null);
    const rects = squarify(cats.map(([k, v]) => ({ key: k, value: v, color: categoryMeta(k).color })), 100, 100);
    const partial = !completeMonths(ds).includes(month);
    const selAmt = selected ? cur?.byCategory[selected] ?? 0 : 0;
    const selPrev = selected ? prev?.byCategory[selected] ?? 0 : 0;
    const change = selPrev ? ((selAmt - selPrev) / selPrev) * 100 : 0;
    const series = selected ? categorySeries(ds, selected) : [];
    const merchants = selected ? merchantsIn(ds, month, selected).slice(0, 6) : [];
    const totalChange = prev?.spend ? ((cur!.spend - prev.spend) / prev.spend) * 100 : 0;

    return (
      <section className="vi-card vi-span-2">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">Where your money went</div>
            <div className="vi-big">
              {money(cur?.spend ?? 0, { cents: false })}
              {prev && !partial && (
                <span className={`vi-delta ${totalChange > 0 ? "up" : "down"}`}>{fmtPct(totalChange)} vs {monthLabel(prev.month)}</span>
              )}
              {partial && <span className="vi-delta">so far · through {fmtDate(lastDate(ds))}</span>}
            </div>
          </div>
          <div className="vi-seg">
            {ms.slice(-6).map((m) => (
              <button key={m} type="button" className={m === month ? "is-on" : ""} onClick={() => { setMonth(m); setSel(null); }}>
                {monthLabel(m)}
              </button>
            ))}
          </div>
        </header>
        <div className="vi-map-wrap">
          <div className="vi-treemap">
            {rects.map((r) => {
              const meta = categoryMeta(r.key);
              return (
                <button
                  key={r.key}
                  type="button"
                  className={`vi-tile ${selected === r.key ? "is-sel" : ""}`}
                  style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%`, ["--c" as any]: meta.color }}
                  onClick={() => setSel(r.key)}
                  title={`${r.key} · ${money(r.value)}`}
                >
                  {r.w * r.h > 40 && (
                    <span className="vi-tile-in">
                      {r.h > 16 && r.w > 9 && <span className="vi-tile-name">{r.key}</span>}
                      {r.h > 6 && r.w > 6 && <span className="vi-tile-amt">{money(r.value, { cents: false })}</span>}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {selected && (
            <aside className="vi-map-side">
              <div className="vi-side-title">
                <span className="vi-dot" style={{ background: categoryMeta(selected).color }} />
                {selected}
              </div>
              <div className="vi-big sm">{money(selAmt)}</div>
              {prev && selPrev > 0 && (
                <div className={`vi-delta ${change > 0 ? "up" : "down"}`}>{fmtPct(change)} vs {monthLabel(prev.month)} ({money(selPrev, { cents: false })})</div>
              )}
              <Sparkline values={series.map((s) => s.amount)} color={categoryMeta(selected).color} width={220} height={40} />
              <div className="vi-muted xs">{series.map((s) => monthLabel(s.month)).join(" · ")}</div>
              <ul className="vi-merchants">
                {merchants.map((m) => (
                  <li key={m.name}>
                    <span>{m.name}<small>{m.count}×</small></span>
                    <b>{money(m.amount)}</b>
                  </li>
                ))}
              </ul>
              <div className="vi-row-btns">
                <button type="button" className="vi-btn" onClick={() => ask(`Why did my ${selected} spending change in ${monthLabel(month, "long")}?`)}>Why?</button>
                <button type="button" className="vi-btn ghost" onClick={() => ask(`Help me cut back on ${selected}`)}>Cut back</button>
              </div>
            </aside>
          )}
        </div>
      </section>
    );
  },
});

/* ---------- Trend ---------- */

export const Trend = defineComponent({
  name: "Trend",
  description:
    "Monthly bar chart from the user's real data with an average line. metric: \"spend\", \"income\", \"net\" (income − spend) or a category name like \"Dining\". months: how many recent months (default 6). title is optional.",
  props: z.object({ metric: z.string(), months: z.number().optional(), title: z.string().optional() }),
  component: function TrendView({ props }) {
    const { ds } = useFinance();
    const money = useMoney();
    const sums = summarize(ds).slice(-(num(props.months, 6) || 6));
    const complete = new Set(completeMonths(ds));
    const metric = String(props.metric ?? "spend");
    const val = (s: (typeof sums)[number]) =>
      metric === "spend" ? s.spend : metric === "income" ? s.income : metric === "net" ? s.income - s.spend : s.byCategory[metric] ?? 0;
    const data = sums.map((s) => ({ label: monthLabel(s.month), value: Math.max(val(s), 0), partial: !complete.has(s.month) }));
    const [pick, setPick] = useState<number | null>(null);
    const chosen = pick !== null ? sums[pick] : null;
    const color = ["spend", "income", "net"].includes(metric) ? (metric === "income" ? "var(--vi-good)" : "var(--vi-accent)") : categoryMeta(metric).color;
    const top = chosen
      ? Object.entries(chosen.byCategory).filter(([k]) => ["spend", "net", "income"].includes(metric) || k === metric).sort((a, b) => b[1] - a[1]).slice(0, 4)
      : [];
    return (
      <section className="vi-card">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">{props.title ?? `${metric[0].toUpperCase()}${metric.slice(1)} by month`}</div>
          </div>
        </header>
        <Bars data={data} format={(n) => money(n, { cents: false })} color={color} highlight={pick ?? undefined} onSelect={setPick} />
        {data.some((d) => d.partial) && <div className="vi-muted xs">* month in progress</div>}
        {chosen && (
          <div className="vi-trend-pick">
            <b>{monthLabel(chosen.month, "long")}</b>
            {top.map(([k, v]) => (
              <span key={k}><i className="vi-dot" style={{ background: categoryMeta(k).color }} />{k} {money(v, { cents: false })}</span>
            ))}
          </div>
        )}
      </section>
    );
  },
});

/* ---------- Transactions ---------- */

export const Transactions = defineComponent({
  name: "Transactions",
  description:
    "Searchable list of the user's real transactions. Optional filters: category (e.g. \"Dining\"), search (merchant text), month (\"YYYY-MM\"), limit (default 25).",
  props: z.object({
    category: z.string().optional(),
    search: z.string().optional(),
    month: z.string().optional(),
    limit: z.number().optional(),
  }),
  component: function TransactionsView({ props }) {
    const { ds } = useFinance();
    const money = useMoney();
    const [q, setQ] = useState(props.search ?? "");
    useEffect(() => setQ(props.search ?? ""), [props.search]);
    const rows = ds.txns
      .filter((t) => (!props.category || t.category.toLowerCase() === String(props.category).toLowerCase()))
      .filter((t) => (!props.month || t.date.startsWith(String(props.month))))
      .filter((t) => (!q || t.merchant.toLowerCase().includes(q.toLowerCase())))
      .slice()
      .reverse();
    const limit = num(props.limit, 25) || 25;
    const [showAll, setShowAll] = useState(false);
    const shown = showAll ? rows : rows.slice(0, limit);
    const total = rows.reduce((a, t) => a + t.amount, 0);
    return (
      <section className="vi-card">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">
              {[props.category, props.month ? monthLabel(String(props.month), "long") : null].filter(Boolean).join(" · ") || "Transactions"}
            </div>
            <div className="vi-big sm">{money(total)} <span className="vi-muted xs">{rows.length} transactions</span></div>
          </div>
          <input className="vi-search" placeholder="Search merchant…" value={q} onChange={(e) => setQ(e.target.value)} />
        </header>
        <ul className="vi-txns">
          {shown.map((t) => (
            <li key={t.id}>
              <span className="vi-txn-ico" style={{ background: categoryMeta(t.category).color }} aria-hidden />
              <span className="vi-txn-main">
                <b>{t.merchant}</b>
                <small>{fmtDate(t.date)} · {t.category}</small>
              </span>
              <span className={`vi-txn-amt ${t.amount > 0 ? "in" : ""}`}>{money(t.amount, { sign: true, cents: true })}</span>
            </li>
          ))}
        </ul>
        {rows.length > limit && (
          <button type="button" className="vi-btn ghost wide" onClick={() => setShowAll((s) => !s)}>
            {showAll ? "Show less" : `Show all ${rows.length}`}
          </button>
        )}
      </section>
    );
  },
});

/* ---------- AffordabilityCheck ---------- */

const TERMS = [1, 3, 6, 12, 24, 36];

export const AffordabilityCheck = defineComponent({
  name: "AffordabilityCheck",
  description:
    "\"Can I afford X?\" simulator. Uses the user's real balance and average monthly income/spend. item: what they want to buy; price: full price as a number. months: 1 = pay in full now, or 3/6/12/24/36 for installments (default 1). downPct: % paid upfront (default 0, ignored when months is 1). apr: yearly interest % (default 0). The user moves sliders and sees monthly cost, balance projection and a verdict.",
  props: z.object({
    item: z.string(),
    price: z.number(),
    months: z.number().optional(),
    downPct: z.number().optional(),
    apr: z.number().optional(),
  }),
  component: function AffordabilityCheckView({ props }) {
    const { ds } = useFinance();
    const money = useMoney();
    const ask = useAsk();
    const avg = averages(ds);
    const { picked } = useScreen();
    const price = Math.max(picked?.price ?? num(props.price, 0), 0);
    const initialTerm = TERMS.includes(num(props.months, 1)) ? num(props.months, 1) : 1;
    const [term, setTerm] = useState(initialTerm);
    const [down, setDown] = useState(Math.min(Math.max(num(props.downPct, 0), 0), 100));
    const [apr, setApr] = useState(Math.min(Math.max(num(props.apr, 0), 0), 36));
    useEffect(() => {
      setTerm(initialTerm);
      setDown(Math.min(Math.max(num(props.downPct, 0), 0), 100));
      setApr(Math.min(Math.max(num(props.apr, 0), 0), 36));
    }, [initialTerm, props.downPct, props.apr]);

    const upfront = term === 1 ? price : (price * down) / 100;
    const principal = price - upfront;
    const r = apr / 100 / 12;
    const n = term === 1 ? 0 : term;
    const payment = n === 0 ? 0 : r > 0 ? (principal * r) / (1 - Math.pow(1 + r, -n)) : principal / n;
    const interest = n === 0 ? 0 : payment * n - principal;
    const free = avg.free;
    const share = free > 0 ? payment / free : payment > 0 ? 9 : 0;
    const cushion = Math.round(avg.spend * 3);
    const horizon = 12;
    const base: number[] = [];
    const withBuy: number[] = [];
    let b0 = ds.balance;
    let b1 = ds.balance - upfront;
    for (let i = 0; i <= horizon; i++) {
      base.push(Math.round(b0));
      withBuy.push(Math.round(b1));
      b0 += free;
      b1 += free - (i < n ? payment : 0);
    }
    const minBal = Math.min(...withBuy);
    const verdict =
      minBal < 0 || share > 0.6 ? "risky" : minBal < cushion || share > 0.3 ? "tight" : "comfortable";
    const verdictText = {
      comfortable: "Comfortable",
      tight: "Doable, but tight",
      risky: "Risky right now",
    }[verdict];
    const why =
      verdict === "comfortable"
        ? `You keep ${money(minBal, { cents: false })} in the bank — above your 3-month cushion of ${money(cushion, { cents: false })}.`
        : minBal < cushion
          ? `Your balance dips to ${money(minBal, { cents: false })}, below a 3-month cushion of ${money(cushion, { cents: false })}.`
          : `The payment eats ${Math.round(share * 100)}% of the ${money(free, { cents: false })} you usually have left each month.`;
    const now = new Date(lastDate(ds));
    const labels = Array.from({ length: horizon + 1 }, (_, i) =>
      new Date(now.getFullYear(), now.getMonth() + i, 1).toLocaleString("en-US", { month: "short" }),
    );
    return (
      <section className="vi-card vi-span-2">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">Can you afford it?</div>
            <div className="vi-big">{props.item} <span className="vi-muted"><Rolled value={price} format={(n) => money(n, { cents: false })} /></span></div>
            {picked && <span className="vi-tag good">Live price · {picked.store}</span>}
          </div>
          <div className={`vi-verdict v-${verdict}`}>
            <span>{verdictText}</span>
          </div>
        </header>
        <div className="vi-afford">
          <div className="vi-controls">
            <label className="vi-field">
              <span>How to pay</span>
              <div className="vi-seg">
                {TERMS.map((t) => (
                  <button key={t} type="button" className={t === term ? "is-on" : ""} onClick={() => setTerm(t)}>
                    {t === 1 ? "Pay now" : `${t}mo`}
                  </button>
                ))}
              </div>
            </label>
            {term !== 1 && (
              <>
                <label className="vi-field">
                  <span>Down payment <b>{down}% · {money(upfront, { cents: false })}</b></span>
                  <input type="range" min={0} max={90} step={5} value={down} onChange={(e) => setDown(Number(e.target.value))} style={{ ["--p" as any]: `${(down / 90) * 100}%` }} />
                </label>
                <label className="vi-field">
                  <span>Interest (APR) <b>{apr}%</b></span>
                  <input type="range" min={0} max={36} step={0.5} value={apr} onChange={(e) => setApr(Number(e.target.value))} style={{ ["--p" as any]: `${(apr / 36) * 100}%` }} />
                </label>
              </>
            )}
            <div className="vi-afford-stats">
              <div><small>Upfront</small><b><Rolled value={upfront} format={(n) => money(n, { cents: false })} /></b></div>
              <div><small>Monthly</small><b>{payment ? <Rolled value={payment} format={(n) => money(n, { cents: true })} /> : "—"}</b></div>
              <div><small>Interest</small><b>{interest > 0.5 ? money(interest, { cents: false }) : "—"}</b></div>
              <div><small>Of your spare cash</small><b className={share > 0.3 ? "bad" : ""}>{payment ? `${Math.round(share * 100)}%` : "—"}</b></div>
            </div>
            <p className="vi-why">{why}</p>
          </div>
          <div className="vi-afford-chart">
            <LineChart
              labels={labels}
              format={(v) => money(v, { cents: false })}
              floor={{ value: cushion, label: "3-month cushion" }}
              series={[
                { name: "Without it", values: base, color: "var(--vi-muted-strong)", dashed: true },
                { name: `With ${props.item}`, values: withBuy, color: verdict === "risky" ? "var(--vi-danger)" : verdict === "tight" ? "var(--vi-warn)" : "var(--vi-good)" },
              ]}
            />
            <div className="vi-muted xs">
              Based on {money(avg.income, { cents: false })}/mo income and {money(avg.spend, { cents: false })}/mo spending ({avg.basis.map((m) => monthLabel(m)).join(", ")}).
            </div>
          </div>
        </div>
        <div className="vi-row-btns">
          <button type="button" className="vi-btn" onClick={() => ask(`Make a plan to save for the ${props.item} (${money(price, { cents: false })}) in cash instead of financing it`)}>
            Save up for it instead
          </button>
          <button type="button" className="vi-btn ghost" onClick={() => ask(`Where could I cut spending to afford the ${props.item} sooner?`)}>
            Find money for it
          </button>
        </div>
      </section>
    );
  },
});

/* ---------- SubscriptionAudit ---------- */

export const SubscriptionAudit = defineComponent({
  name: "SubscriptionAudit",
  description:
    "Every recurring charge detected in the user's data, grouped by type with overlaps flagged, each with a keep/cancel toggle and a live savings total. suggestions: Suggest(name, reason) for the ones you recommend cancelling (pre-toggled to cancel). note: optional one-line summary.",
  props: z.object({ suggestions: z.array(Suggest.ref), note: z.string().optional() }),
  component: function SubscriptionAuditView({ props }) {
    const { ds } = useFinance();
    const money = useMoney();
    const ask = useAsk();
    const subs = useMemo(() => detectSubscriptions(ds), [ds]);
    const suggestions = propsOf<{ name: string; reason: string }>(props.suggestions);
    const reasonFor = (name: string) =>
      suggestions.find((s) => s.name && (s.name.toLowerCase() === name.toLowerCase() || name.toLowerCase().includes(s.name.toLowerCase())))?.reason;
    const suggestedKey = suggestions.map((s) => s.name).join("|");
    const [cancel, setCancel] = useState<Set<string>>(new Set());
    const touched = useRef(false);
    useEffect(() => {
      if (touched.current) return;
      setCancel(new Set(subs.filter((s) => reasonFor(s.name)).map((s) => s.name)));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [suggestedKey, subs]);
    const kinds = new Map<string, typeof subs>();
    for (const s of subs) kinds.set(s.kind, [...(kinds.get(s.kind) ?? []), s]);
    const total = subs.reduce((a, s) => a + s.amount, 0);
    const saving = subs.filter((s) => cancel.has(s.name)).reduce((a, s) => a + s.amount, 0);
    const toggle = (name: string) => {
      touched.current = true;
      setCancel((prev) => {
        const next = new Set(prev);
        if (next.has(name)) next.delete(name);
        else next.add(name);
        return next;
      });
    };
    const groups = [...kinds.entries()].sort((a, b) => b[1].length - a[1].length);
    return (
      <section className="vi-card vi-span-2">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">Recurring charges</div>
            <div className="vi-big">{money(total)}<span className="vi-muted">/mo · {subs.length} services · {money(total * 12, { cents: false })}/yr</span></div>
            {props.note && <div className="vi-muted">{props.note}</div>}
          </div>
        </header>
        <div className="vi-subs">
          {groups.map(([kind, list]) => (
            <div key={kind} className="vi-sub-group">
              <div className="vi-sub-kind">
                {kind}
                {list.length > 1 && OVERLAP_KINDS.has(kind) && <span className="vi-tag warn">{list.length} overlapping</span>}
              </div>
              {list.map((s) => {
                const off = cancel.has(s.name);
                const reason = reasonFor(s.name);
                return (
                  <button key={s.name} type="button" className={`vi-sub ${off ? "is-off" : ""}`} onClick={() => toggle(s.name)}>
                    <span className="vi-sub-logo">{s.name[0]}</span>
                    <span className="vi-sub-main">
                      <b>{s.name}</b>
                      <small>{reason ? <span className="vi-tag">Suggested</span> : null}{reason ?? `Charged ${s.months} months in a row · last ${fmtDate(s.lastCharge)}`}</small>
                    </span>
                    <span className="vi-sub-amt">{money(s.amount)}</span>
                    <span className={`vi-switch ${off ? "" : "on"}`} aria-label={off ? "Cancel" : "Keep"}><i /></span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="vi-sticky">
          <div>
            <div className="vi-muted xs">Cancelling {cancel.size} of {subs.length}</div>
            <div className="vi-big sm good">Save <Rolled value={saving} format={(n) => money(n, { cents: true })} />/mo, <Rolled value={saving * 12} format={(n) => money(n, { cents: false })} />/yr</div>
          </div>
          <button
            type="button"
            className="vi-btn"
            disabled={!cancel.size}
            onClick={() => ask(`Walk me through cancelling ${[...cancel].join(", ")}`)}
          >
            Help me cancel {cancel.size || ""}
          </button>
        </div>
      </section>
    );
  },
});

const OVERLAP_KINDS = new Set(["Streaming video", "Audio", "Fitness", "Cloud storage", "News & reading"]);

/* ---------- BillSplit ---------- */

const AVATAR_COLORS = ["#25467A", "#2F6B4F", "#9C3A2E", "#6A4C8C", "#8A5D0C", "#2D6E7A", "#8E3B5E", "#56625D"];

export const BillSplit = defineComponent({
  name: "BillSplit",
  description:
    "Split a receipt between people. title: place or occasion. items: Item(name, price, qty?) for each receipt line (prices are line totals, before tax/tip). people: names; put \"You\" first. taxPct and tipPct are percentages (default 0 and 0). paidBy: who paid (default first person). The user taps names on each line to assign who had what; shared lines split evenly.",
  props: z.object({
    title: z.string(),
    items: z.array(Item.ref),
    people: z.array(z.string()),
    taxPct: z.number().optional(),
    tipPct: z.number().optional(),
    paidBy: z.string().optional(),
  }),
  component: function BillSplitView({ props }) {
    const money = useMoney();
    const { toast } = useFinance();
    const items = propsOf<{ name: string; price: number; qty?: number }>(props.items).filter((i) => i.name);
    const people = (Array.isArray(props.people) ? props.people : []).filter(Boolean).map(String);
    const payer = props.paidBy && people.includes(props.paidBy) ? props.paidBy : people[0];
    const [assign, setAssign] = useState<Record<number, string[]>>({});
    const [tip, setTip] = useState(num(props.tipPct, 0));
    useEffect(() => setTip(num(props.tipPct, 0)), [props.tipPct]);
    const taxPct = num(props.taxPct, 0);
    const whoFor = (i: number) => assign[i] ?? people;
    const toggle = (i: number, p: string) =>
      setAssign((a) => {
        const cur = a[i] ?? people;
        const next = cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p];
        return { ...a, [i]: next.length ? next : cur };
      });
    const subtotal = items.reduce((a, i) => a + num(i.price), 0);
    const mult = 1 + taxPct / 100 + tip / 100;
    const owed: Record<string, number> = Object.fromEntries(people.map((p) => [p, 0]));
    items.forEach((it, i) => {
      const w = whoFor(i);
      for (const p of w) owed[p] = (owed[p] ?? 0) + (num(it.price) / w.length) * mult;
    });
    const total = subtotal * mult;
    const requestText = people
      .filter((p) => p !== payer)
      .map((p) => `${p}: ${money(owed[p] ?? 0, { cents: true })}`)
      .join("\n");
    return (
      <section className="vi-card vi-span-2">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">Split the bill</div>
            <div className="vi-big">{props.title} <span className="vi-muted"><Rolled value={total} format={(n) => money(n, { cents: true })} /></span></div>
          </div>
          <div className="vi-seg">
            {[0, 10, 15, 18, 20].map((t) => (
              <button key={t} type="button" className={t === tip ? "is-on" : ""} onClick={() => setTip(t)}>
                {t ? `${t}% tip` : "No tip"}
              </button>
            ))}
          </div>
        </header>
        <div className="vi-split">
          <ul className="vi-items">
            {items.map((it, i) => {
              const w = whoFor(i);
              return (
                <li key={i}>
                  <div className="vi-item-top">
                    <span>{it.qty && it.qty > 1 ? `${it.qty}× ` : ""}{it.name}</span>
                    <b>{money(num(it.price), { cents: true })}</b>
                  </div>
                  <div className="vi-item-people">
                    {people.map((p, pi) => (
                      <button
                        key={p}
                        type="button"
                        className={`vi-av ${w.includes(p) ? "on" : ""}`}
                        style={{ ["--c" as any]: AVATAR_COLORS[pi % AVATAR_COLORS.length] }}
                        onClick={() => toggle(i, p)}
                        title={p}
                      >
                        {p.slice(0, 2)}
                      </button>
                    ))}
                    <small className="vi-muted">{w.length === people.length ? "shared by all" : w.length === 1 ? w[0] : `${w.length} people`}</small>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="vi-owed">
            <div className="vi-muted xs">Subtotal {money(subtotal, { cents: true })}{taxPct ? ` · tax ${taxPct}%` : ""}{tip ? ` · tip ${tip}%` : ""}</div>
            {people.map((p, pi) => (
              <div key={p} className="vi-owed-row">
                <span className="vi-av on" style={{ ["--c" as any]: AVATAR_COLORS[pi % AVATAR_COLORS.length] }}>{p.slice(0, 2)}</span>
                <span className="vi-owed-name">{p}{p === payer && <small> paid</small>}</span>
                <b><Rolled value={owed[p] ?? 0} format={(n) => money(n, { cents: true })} /></b>
              </div>
            ))}
            <button
              type="button"
              className="vi-btn wide"
              onClick={() => {
                const text = `${props.title} — ${payer} paid ${money(total, { cents: true })}\n${requestText}`;
                try {
                  void navigator.clipboard?.writeText(text);
                  toast("Payment requests copied");
                } catch {
                  toast("Couldn't copy");
                }
              }}
            >
              Copy payment requests
            </button>
          </div>
        </div>
      </section>
    );
  },
});

/* ---------- BudgetPlanner ---------- */

export const BudgetPlanner = defineComponent({
  name: "BudgetPlanner",
  description:
    "Envelope budget for next month. month: label like \"January 2027\". envelopes: Envelope(category, planned) for 5–9 categories, including \"Savings\". income defaults to the user's average monthly income. Shows last month's actual per category, lets the user drag each amount, tracks what's left to assign, and saves the plan.",
  props: z.object({ month: z.string(), envelopes: z.array(Envelope.ref), income: z.number().optional() }),
  component: function BudgetPlannerView({ props }) {
    const { ds, saveBudget, savedBudget, toast } = useFinance();
    const money = useMoney();
    const avg = averages(ds);
    const income = num(props.income, avg.income) || avg.income;
    const lastFull = completeMonths(ds).at(-1);
    const last = summarize(ds).find((s) => s.month === lastFull);
    const envs = propsOf<{ category: string; planned: number }>(props.envelopes).filter((e) => e.category);
    const key = envs.map((e) => `${e.category}:${e.planned}`).join("|");
    const [plan, setPlan] = useState<Record<string, number>>({});
    useEffect(() => {
      setPlan(Object.fromEntries(envs.map((e) => [e.category, Math.round(num(e.planned))])));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    const assigned = Object.values(plan).reduce((a, v) => a + v, 0);
    const left = income - assigned;
    const step = ds.currency === "VND" ? 100000 : 10;
    const set = (c: string, v: number) => setPlan((p) => ({ ...p, [c]: Math.max(0, Math.round(v / step) * step) }));
    return (
      <section className="vi-card vi-span-2">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">Budget · {props.month}</div>
            <div className="vi-big">{money(income, { cents: false })} <span className="vi-muted">income to assign</span></div>
          </div>
          <div className={`vi-left ${Math.abs(left) < step ? "ok" : left < 0 ? "over" : ""}`}>
            <small>{left < 0 ? "Over by" : "Left to assign"}</small>
            <b><Rolled value={Math.abs(left)} format={(n) => money(n, { cents: false })} /></b>
          </div>
        </header>
        <div className="vi-assign-bar">
          {envs.map((e) => (
            <i key={e.category} style={{ width: `${((plan[e.category] ?? 0) / Math.max(income, assigned)) * 100}%`, background: categoryMeta(e.category).color }} title={e.category} />
          ))}
        </div>
        <div className="vi-envs">
          {envs.map((e) => {
            const v = plan[e.category] ?? 0;
            const actual = last?.byCategory[e.category];
            const max = Math.max(v * 2, (actual ?? 0) * 1.6, step * 20);
            const meta = categoryMeta(e.category);
            return (
              <div key={e.category} className="vi-env">
                <div className="vi-env-top">
                  <span className="vi-env-name"><em style={{ background: meta.color }} aria-hidden />{e.category}</span>
                  <span className="vi-stepper">
                    <button type="button" onClick={() => set(e.category, v - step * 5)}>−</button>
                    <b>{money(v, { cents: false })}</b>
                    <button type="button" onClick={() => set(e.category, v + step * 5)}>+</button>
                  </span>
                </div>
                <input type="range" min={0} max={max} step={step} value={v} onChange={(ev) => set(e.category, Number(ev.target.value))} style={{ ["--c" as any]: meta.color, ["--p" as any]: `${Math.min(100, (v / max) * 100)}%` }} />
                {actual !== undefined && lastFull && (
                  <div className={`vi-env-note ${actual > v ? "over" : ""}`}>
                    {monthLabel(lastFull)} actual {money(actual, { cents: false })}
                    {actual > v ? ` · ${money(actual - v, { cents: false })} to trim` : " · fits"}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="vi-row-btns">
          <button
            type="button"
            className="vi-btn"
            onClick={() => {
              saveBudget(plan);
              toast(`Budget for ${props.month} saved`);
            }}
          >
            {savedBudget ? "Update saved plan" : "Save this plan"}
          </button>
          {left > step && (
            <button type="button" className="vi-btn ghost" onClick={() => set("Savings", (plan.Savings ?? 0) + left)}>
              Put {money(left, { cents: false })} into Savings
            </button>
          )}
        </div>
      </section>
    );
  },
});

/* ---------- Live prices via Monid ---------- */

export const Offer = defineComponent({
  name: "Offer",
  description: "One store's current price inside PriceCompare. Copy store, price (a number) and url exactly from the monid_run output; never estimate.",
  props: z.object({ store: z.string(), price: z.number(), url: z.string().optional(), note: z.string().optional() }),
  component: () => null,
});

/** Every number that appears in a tool's raw output, so prices on screen can be checked against it. */
function numbersIn(raw: string): number[] {
  return (raw.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((s) => Number(s.replace(/,/g, ""))).filter(Number.isFinite);
}
const foundIn = (nums: number[], price: number) => nums.some((n) => Math.abs(n - price) < 0.005 || Math.abs(n - price * 100) < 0.5);
const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined);

export const PriceCompare = defineComponent({
  name: "PriceCompare",
  description:
    "Current prices for one product from several stores, fetched live with monid_run. item: the product. offers: Offer(store, price, url?, note?) copied from the run output. runId: the runId monid_run returned (each price is checked against that run). The user taps a store to use its price in AffordabilityCheck on the same screen. Only use after a successful monid_run.",
  props: z.object({ item: z.string(), offers: z.array(Offer.ref), runId: z.string().optional() }),
  component: function PriceCompareView({ props }) {
    const money = useMoney();
    const { runs, picked, pick } = useScreen();
    const run = runs.find((r) => r.runId && r.runId === props.runId);
    const nums = useMemo(() => (run ? numbersIn(run.output) : []), [run]);
    const offers = propsOf<{ store: string; price: number; url?: string; note?: string }>(props.offers)
      .filter((o) => o.store && num(o.price) > 0)
      .sort((a, b) => num(a.price) - num(b.price));
    const checked = offers.filter((o) => run && foundIn(nums, num(o.price))).length;
    const low = offers[0] ? num(offers[0].price) : 0;
    const high = offers.at(-1) ? num(offers.at(-1)!.price) : 0;
    return (
      <section className="vi-card vi-span-2">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">Live prices · {props.item}</div>
            <div className="vi-big">
              {offers.length ? money(low, { cents: false }) : "—"}
              {offers.length > 1 && <span className="vi-muted"> to {money(high, { cents: false })} · {offers.length} stores</span>}
            </div>
          </div>
          <div className={`vi-source ${run ? (checked === offers.length ? "ok" : "partial") : "none"}`}>
            {run ? (
              <>
                <small>via Monid · {run.providerName ?? run.provider}</small>
                <b>{checked}/{offers.length} prices found in the run</b>
              </>
            ) : (
              <>
                <small>No Monid run attached</small>
                <b>Prices not verified</b>
              </>
            )}
          </div>
        </header>
        <ul className="vi-offers">
          {offers.map((o, i) => {
            const p = num(o.price);
            const on = picked?.store === o.store && picked.price === p;
            const ok = run ? foundIn(nums, p) : null;
            const url = safeUrl(o.url);
            return (
              <li key={`${o.store}-${i}`} className={on ? "is-on" : ""}>
                <button type="button" className="vi-offer" onClick={() => pick(on ? null : { store: o.store, price: p })}>
                  <span className="vi-sub-logo">{o.store[0]}</span>
                  <span className="vi-sub-main">
                    <b>{o.store}{i === 0 && offers.length > 1 && <span className="vi-tag good">Lowest</span>}</b>
                    <small>
                      {ok === true ? "✓ matches Monid data" : ok === false ? "⚠ not found in Monid data" : "unverified"}
                      {o.note ? ` · ${o.note}` : ""}
                    </small>
                  </span>
                  <span className="vi-sub-amt">{money(p, { cents: true })}</span>
                  <span className="vi-offer-use">{on ? "Using" : "Use"}</span>
                </button>
                {url && (
                  <a className="vi-offer-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${o.store}`}>↗</a>
                )}
              </li>
            );
          })}
        </ul>
        {picked && <div className="vi-muted xs">The affordability check below now uses {picked.store}&apos;s price.</div>}
      </section>
    );
  },
});

/* ---------- Cancel subscriptions, with steps found via Monid ---------- */

export const Cancel = defineComponent({
  name: "Cancel",
  description:
    "How to cancel one subscription, inside CancelPlan. name must match a subscription name from the data. steps: 2–5 short imperative steps taken from the monid_run search results. sourceUrl: the page the steps came from, copied exactly from the run output. runId: the monid_run that found it. listedPrice: the monthly price the service lists today for the user's plan, a number copied from the run output (omit if not in it). cheaperPlan / cheaperPrice: a cheaper plan of the same service and its monthly price from the run output, if one exists. tip: optional one-liner (e.g. use remaining credits first).",
  props: z.object({
    name: z.string(),
    steps: z.array(z.string()),
    sourceUrl: z.string().optional(),
    runId: z.string().optional(),
    listedPrice: z.number().optional(),
    cheaperPlan: z.string().optional(),
    cheaperPrice: z.number().optional(),
    tip: z.string().optional(),
  }),
  component: () => null,
});

const urlsIn = (raw: string) => raw.match(/https?:\/\/[^\s"'<>\\)]+/g) ?? [];
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
const nextCharge = (last: string) => {
  const [y, m, d] = last.split("-").map(Number);
  const dt = new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};

type Outcome = { kind: "cancelled" } | { kind: "downgraded"; plan: string; price: number };
const OUTCOMES_KEY = "vyra:cancel-plan";

/** ✓ / ⚠ / nothing, for a number the model copied from a Monid run. */
function Check({ ok }: { ok: boolean | null }) {
  if (ok === null) return null;
  return <span className={`vi-check ${ok ? "ok" : "warn"}`} title={ok ? "Found in the Monid search results" : "Not found in the Monid search results"}>{ok ? "✓" : "⚠"}</span>;
}

export const CancelPlan = defineComponent({
  name: "CancelPlan",
  description:
    "Step-by-step cancellation checklist for subscriptions the user chose to cancel, with the price each service lists today and a cheaper plan to downgrade to instead. items: Cancel(...) per service. What the user pays and the next charge date come from the user's data (don't write them). With Monid AVAILABLE, find steps and plan prices with a web search monid_run per service and pass its runId, sourceUrl and the prices; otherwise give general steps without a source or prices.",
  props: z.object({ items: z.array(Cancel.ref) }),
  component: function CancelPlanView({ props }) {
    const { ds, toast } = useFinance();
    const money = useMoney();
    const { runs } = useScreen();
    const subs = useMemo(() => detectSubscriptions(ds), [ds]);
    const items = propsOf<{
      name: string;
      steps?: string[];
      sourceUrl?: string;
      runId?: string;
      listedPrice?: number;
      cheaperPlan?: string;
      cheaperPrice?: number;
      tip?: string;
    }>(props.items).filter((i) => i.name);
    const [ticked, setTicked] = useState<Record<string, boolean>>({});
    const [outcomes, setOutcomes] = useState<Record<string, Outcome>>(() => {
      try {
        return JSON.parse(localStorage.getItem(OUTCOMES_KEY) ?? "{}");
      } catch {
        return {};
      }
    });
    const setOutcome = (name: string, o: Outcome | null) => {
      const next = { ...outcomes };
      if (o) next[name] = o;
      else delete next[name];
      setOutcomes(next);
      try {
        localStorage.setItem(OUTCOMES_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      if (o) toast(o.kind === "cancelled" ? `${name} marked as cancelled` : `${name} switched to ${o.plan}`);
    };
    const rows = items.map((it) => {
      const sub = subs.find((s) => s.name.toLowerCase() === it.name.toLowerCase() || s.name.toLowerCase().includes(it.name.toLowerCase()));
      const run = runs.find((r) => r.runId && r.runId === it.runId);
      const nums = run ? numbersIn(run.output) : [];
      const url = safeUrl(it.sourceUrl);
      const found = run && url ? urlsIn(run.output).some((u) => u === url || hostOf(u) === hostOf(url)) : null;
      const listed = num(it.listedPrice) > 0 ? num(it.listedPrice) : null;
      const cheaper = num(it.cheaperPrice) > 0 && it.cheaperPlan ? num(it.cheaperPrice) : null;
      return {
        ...it,
        key: sub?.name ?? it.name,
        sub,
        run,
        url,
        found,
        listed,
        listedOk: listed !== null && run ? foundIn(nums, listed) : null,
        cheaper,
        cheaperOk: cheaper !== null && run ? foundIn(nums, cheaper) : null,
      };
    });
    const pays = (r: (typeof rows)[number]) => r.sub?.amount ?? 0;
    const savingOf = (r: (typeof rows)[number]) => {
      const o = outcomes[r.key];
      if (!o) return 0;
      return o.kind === "cancelled" ? pays(r) : Math.max(pays(r) - o.price, 0);
    };
    const total = rows.reduce((a, r) => a + pays(r), 0);
    const saved = rows.reduce((a, r) => a + savingOf(r), 0);
    const doneCount = rows.filter((r) => outcomes[r.key]).length;
    return (
      <section className="vi-card vi-span-2">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">Cancel or downgrade</div>
            <div className="vi-big">
              {money(total)}<span className="vi-muted">/mo · {money(total * 12, { cents: false })}/yr to win back</span>
            </div>
          </div>
          <div className={`vi-left ${doneCount === rows.length && rows.length ? "ok" : ""}`}>
            <small>Done {doneCount} of {rows.length}</small>
            <b><Rolled value={saved} format={(n) => money(n, { cents: true })} />/mo</b>
          </div>
        </header>
        <div className="vi-cancels">
          {rows.map((r) => {
            const o = outcomes[r.key];
            const steps = (Array.isArray(r.steps) ? r.steps : []).filter(Boolean).map(String);
            const rise = r.listed !== null && r.sub ? r.listed - r.sub.amount : 0;
            const base = r.listed ?? pays(r);
            const showCheaper = r.cheaper !== null && r.cheaper < base - 0.005;
            return (
              <div key={r.name} className={`vi-cancel ${o ? "is-done" : ""}`}>
                <div className="vi-cancel-top">
                  <span className="vi-sub-logo">{r.name[0]}</span>
                  <span className="vi-sub-main">
                    <b>{r.key}{o?.kind === "downgraded" && <span className="vi-tag good">Now on {o.plan}</span>}</b>
                    <small>
                      {r.sub
                        ? `You pay ${money(r.sub.amount)}/mo · next charge ~${fmtDate(nextCharge(r.sub.lastCharge))}, cancel before then`
                        : "Not found in your recurring charges"}
                    </small>
                  </span>
                  <button type="button" className={`vi-btn ${o ? "ghost" : ""}`} onClick={() => setOutcome(r.key, o ? null : { kind: "cancelled" })}>
                    {o ? "Undo" : "Mark cancelled"}
                  </button>
                </div>
                {r.listed !== null && (
                  <div className="vi-cancel-price">
                    Listed today: <b>{money(r.listed)}/mo</b> <Check ok={r.listedOk} />
                    {r.sub && Math.abs(rise) > 0.005 && (
                      <span className={rise > 0 ? "rise" : ""}>
                        {rise > 0
                          ? ` · ${money(rise)} more than your last charge — your next bill may go up`
                          : ` · ${money(-rise)} less than your last charge`}
                      </span>
                    )}
                  </div>
                )}
                {showCheaper && !o && (
                  <div className="vi-downgrade">
                    <span>
                      Or keep it cheaper: <b>{r.cheaperPlan}</b> at {money(r.cheaper!)}/mo <Check ok={r.cheaperOk} />
                      <small> · saves {money(base - r.cheaper!)}/mo vs {r.listed !== null ? "the listed price" : "what you pay"}</small>
                    </span>
                    <button type="button" className="vi-btn ghost" onClick={() => setOutcome(r.key, { kind: "downgraded", plan: r.cheaperPlan!, price: r.cheaper! })}>
                      Downgrade instead
                    </button>
                  </div>
                )}
                {o?.kind !== "downgraded" && (
                  <ol className="vi-steps">
                    {steps.map((s, i) => {
                      const id = `${r.name}#${i}`;
                      return (
                        <li key={id}>
                          <label>
                            <input type="checkbox" checked={!!o || !!ticked[id]} onChange={(e) => setTicked((t) => ({ ...t, [id]: e.target.checked }))} />
                            <span>{s}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ol>
                )}
                {r.tip && <div className="vi-cancel-tip">💡 {r.tip}</div>}
                <div className="vi-cancel-src">
                  {r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer">{hostOf(r.url)} ↗</a> : <span>No source link</span>}
                  <span className={r.found === true ? "ok" : "warn"}>
                    {r.found === true
                      ? `✓ found via Monid · ${r.run!.providerName ?? r.run!.provider}`
                      : r.run
                        ? "⚠ link not in the Monid search results"
                        : "General steps, not checked against a live source"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  },
});

/* ---------- Merchants sorted with Monid ---------- */

export const MerchantReview = defineComponent({
  name: "MerchantReview",
  description:
    "Review of merchants Vyra categorized with a Monid web lookup (they didn't match its built-in rules). Reads the user's data; the user can change any category. Takes no data from you; title is optional.",
  props: z.object({ title: z.string().optional() }),
  component: function MerchantReviewView({ props }) {
    const { ds, recategorize } = useFinance();
    const money = useMoney();
    const rows = useMemo(() => {
      const map = new Map<string, { name: string; category: string; note?: string; url?: string; total: number; count: number }>();
      for (const t of ds.txns) {
        if (t.catSource !== "monid") continue;
        const name = normalizeMerchant(t.merchant);
        const r = map.get(name) ?? { name, category: t.category, note: t.catNote, url: t.catUrl, total: 0, count: 0 };
        r.total += -t.amount;
        r.count += 1;
        map.set(name, r);
      }
      return [...map.values()].sort((a, b) => b.total - a.total);
    }, [ds]);
    const options = Object.keys(CATEGORIES).filter((c) => c !== "Income" && c !== "Savings");
    const left = new Set(ds.txns.filter((t) => t.category === "Other" && t.amount < 0).map((t) => normalizeMerchant(t.merchant))).size;
    return (
      <section className="vi-card vi-span-2">
        <header className="vi-card-head">
          <div>
            <div className="vi-eyebrow">{props.title ?? "Merchants sorted with Monid"}</div>
            <div className="vi-big sm">
              {rows.filter((r) => r.category !== "Other").length} sorted
              <span className="vi-muted xs"> · {left} still in Other</span>
            </div>
          </div>
        </header>
        {!rows.length && <div className="vi-muted">No merchants have been looked up yet. Upload a statement and tap “Sort with Monid”.</div>}
        <ul className="vi-merchant-review">
          {rows.map((r) => {
            const meta = categoryMeta(r.category);
            const url = safeUrl(r.url);
            return (
              <li key={r.name}>
                <span className="vi-txn-ico" style={{ background: meta.color }} aria-hidden />
                <span className="vi-txn-main">
                  <b>{r.name}</b>
                  <small>
                    {r.count}× · {money(r.total)}{r.note ? ` · “${r.note}”` : ""}
                    {url && <> · <a href={url} target="_blank" rel="noopener noreferrer">{hostOf(url)} ↗</a></>}
                  </small>
                </span>
                <select value={r.category} onChange={(e) => recategorize(r.name, e.target.value)} aria-label={`Category for ${r.name}`}>
                  {options.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      </section>
    );
  },
});

export const ToolReceipt = defineComponent({
  name: "ToolReceipt",
  description:
    "Receipt of the paid Monid tools the agent ran for this screen: provider, endpoint, price, time and wallet balance. Takes no data from you; add ToolReceipt() near the end of any screen where you called monid_run. note is optional.",
  props: z.object({ note: z.string().optional() }),
  component: function ToolReceiptView({ props }) {
    const streaming = useIsStreaming();
    return <MonidReceipt note={props.note} streaming={streaming} />;
  },
});

export function MonidReceipt({ note, streaming = false }: { note?: string; streaming?: boolean }) {
  const { runs, wallet, blocked } = useScreen();
  if (!runs.length && !blocked.length) {
    return streaming ? null : <div className="vi-muted xs">No paid tools were used for this screen.</div>;
  }
  const worst = runs.reduce((a, r) => a + (r.cost ?? 0), 0);
  const actual = wallet && wallet.before !== null && wallet.after !== null ? wallet.before - wallet.after : null;
  // Tool prices go down to fractions of a cent ($0.00015): keep 3 significant digits, at least 2 decimals.
  const usd = (n: number) => {
    if (!n) return "$0.00";
    const s = String(+n.toPrecision(3));
    const dec = s.split(".")[1]?.length ?? 0;
    return `$${dec < 2 ? n.toFixed(2) : s}`;
  };
  return (
    <section className="vi-receipt" aria-label="Receipt for the paid tools used on this screen">
      <div className="vi-receipt-head">
        <b>MONID</b>
        <small>Tools the agent paid for to answer this</small>
      </div>
      <ul className="vi-receipt-rows">
        {runs.map((r, i) => (
          <li key={r.runId || i}>
            <div className="vi-receipt-line">
              <span>{r.providerName ?? r.provider}</span>
              <span className="lead" />
              <b>{r.cost !== null ? usd(r.cost) : "n/a"}</b>
            </div>
            <div className="vi-receipt-meta">{r.endpoint}, {r.priceLabel}, {(r.ms / 1000).toFixed(1)}s, {r.status.toLowerCase()}</div>
            <details>
              <summary>Show raw output</summary>
              <pre>{r.output.slice(0, 4000)}{r.output.length > 4000 ? "\n…" : ""}</pre>
            </details>
          </li>
        ))}
        {blocked.map((b, i) => (
          <li key={`b${i}`} className="is-blocked">
            <div className="vi-receipt-line">
              <span>{b.provider}</span>
              <span className="lead" />
              <b>not run</b>
            </div>
            <div className="vi-receipt-meta">{b.reason}</div>
          </li>
        ))}
      </ul>
      <div className="vi-receipt-totals">
        <div className="vi-receipt-line">
          <span>{actual !== null ? "Charged" : "Up to"}</span>
          <span className="lead" />
          <b>{usd(actual !== null ? Math.max(actual, 0) : worst)}</b>
        </div>
        {wallet?.after != null && (
          <div className="vi-receipt-line">
            <span>Wallet balance</span>
            <span className="lead" />
            <span>${wallet.after.toFixed(wallet.after < 100 ? 3 : 2)}{wallet.currency !== "USD" ? ` ${wallet.currency}` : ""}</span>
          </div>
        )}
      </div>
      {note && <div className="vi-receipt-note">{note}</div>}
    </section>
  );
}

/* ---------- Screen (root) ---------- */

export const Screen = defineComponent({
  name: "Screen",
  description:
    "The whole answer: one app screen. title: short screen title (≤ 6 words). children: blocks in reading order. subtitle: one line of context with the key number.",
  props: z.object({
    title: z.string(),
    children: z.array(
      z.union([
        Kpis.ref,
        Insight.ref,
        SpendingMap.ref,
        Trend.ref,
        Transactions.ref,
        AffordabilityCheck.ref,
        SubscriptionAudit.ref,
        BillSplit.ref,
        BudgetPlanner.ref,
        PriceCompare.ref,
        CancelPlan.ref,
        MerchantReview.ref,
        ToolReceipt.ref,
        NextSteps.ref,
      ]),
    ),
    subtitle: z.string().optional(),
  }),
  component: ({ props, renderNode }) => (
    <div className="vi-screen">
      <div className="vi-screen-head">
        <h1>{props.title}</h1>
        {props.subtitle && <p>{props.subtitle}</p>}
      </div>
      <div className="vi-grid">{renderNode(props.children)}</div>
    </div>
  ),
});

export type { El };
