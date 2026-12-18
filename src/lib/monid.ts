/**
 * Server-only client for Monid (https://docs.monid.ai): one API key, one prepaid
 * wallet, thousands of paid agent tools. Flow: discover → inspect → run.
 * Field names follow docs.monid.ai/api/overview; responses are read defensively.
 */

const BASE = process.env.MONID_BASE_URL || "https://api.monid.ai";

export const monidEnabled = () => !!process.env.MONID_API_KEY;

export class MonidError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** `retry`: try once more on a dropped connection. Only for free, read-only calls, never /v1/run. */
async function call<T>(
  path: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal; retry?: boolean } = {},
): Promise<{ status: number; data: T }> {
  const send = () =>
    fetch(`${BASE}${path}`, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: {
        Authorization: `Bearer ${process.env.MONID_API_KEY}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
    });
  let res: Response;
  try {
    res = await send();
  } catch (e) {
    if (!init.retry || init.signal?.aborted) throw e;
    await new Promise((r) => setTimeout(r, 800));
    res = await send();
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } | string; message?: string };
  if (!res.ok) {
    const msg =
      (typeof data?.error === "string" ? data.error : data?.error?.message) ??
      data?.message ??
      `Monid request failed (${res.status})`;
    throw new MonidError(res.status === 402 ? `Monid wallet balance too low: ${msg}` : msg, res.status);
  }
  return { status: res.status, data };
}

/**
 * A tool's price, flattened. Monid lists prices as
 * `{ type: "PER_CALL" | "PER_RESULT", amount: { value, currency } }`,
 * `{ type: "PER_UNIT", amount, per, unit }` or `{ type: "TIERED", default, tiers: [{ price }] }`.
 */
export type MonidPrice = {
  type: string;
  amount: number;
  currency: string;
  flatFee?: number;
  per?: number;
  unit?: string;
  tiers?: MonidPrice[];
};
export type MonidTool = { provider: string; providerName?: string; endpoint: string; description?: string; price?: MonidPrice };

const money = (v: unknown): number | undefined => {
  const n = typeof v === "object" && v !== null ? Number((v as { value?: unknown }).value) : typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** Reads any price shape Monid returns; undefined when there is no usable amount. */
export function normalizePrice(raw: unknown): MonidPrice | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const type = String(r.type ?? "PER_CALL").toUpperCase();
  const tiers = Array.isArray(r.tiers)
    ? r.tiers.map((t) => normalizePrice((t as { price?: unknown })?.price ?? t)).filter((t): t is MonidPrice => !!t)
    : undefined;
  const base = type === "TIERED" && r.default ? normalizePrice(r.default) : undefined;
  const amount = money(r.amount) ?? base?.amount;
  if (amount === undefined) return undefined;
  const currency = String((r.amount as { currency?: unknown })?.currency ?? r.currency ?? base?.currency ?? "USD");
  return {
    type: type === "TIERED" && base ? "TIERED" : type,
    amount,
    currency,
    flatFee: money(r.flatFee),
    per: Number.isFinite(Number(r.per)) && Number(r.per) > 0 ? Number(r.per) : undefined,
    unit: typeof r.unit === "string" ? r.unit : undefined,
    tiers: tiers?.length ? tiers : undefined,
  };
}

const toTool = (t: Record<string, unknown>): MonidTool => ({
  provider: String(t.provider ?? ""),
  providerName: typeof t.providerName === "string" ? t.providerName : undefined,
  endpoint: String(t.endpoint ?? ""),
  description: typeof t.description === "string" ? t.description : undefined,
  price: normalizePrice(t.price),
});

export async function discover(query: string, limit = 8, signal?: AbortSignal): Promise<MonidTool[]> {
  const { data } = await call<{ results?: Record<string, unknown>[] }>("/v1/discover", {
    body: { query, limit: Math.min(Math.max(Math.round(limit), 1), 20) },
    signal,
    retry: true,
  });
  return Array.isArray(data.results) ? data.results.map(toTool).filter((t) => t.provider && t.endpoint) : [];
}

export type MonidToolDetail = MonidTool & { summary?: string; method?: string; input?: unknown; priceNotes?: string[] };

/** One tool's details. `input` is the schema Monid expects, e.g. `{ queryParams: {…} }` or `{ body: {…} }`. */
export async function inspect(provider: string, endpoint: string, signal?: AbortSignal): Promise<MonidToolDetail> {
  const { data } = await call<Record<string, unknown>>("/v1/inspect", { body: { provider, endpoint }, signal, retry: true });
  const notes = (data.price as { notes?: unknown } | undefined)?.notes;
  return {
    ...toTool({ provider, endpoint, ...data }),
    summary: typeof data.summary === "string" ? data.summary : undefined,
    method: typeof data.method === "string" ? data.method : undefined,
    input: data.input ?? data.inputSchema ?? data.input_schema,
    priceNotes: Array.isArray(notes) ? notes.map(String) : undefined,
  };
}

/** "$0.015/call", "$0.004 per 10 results", "$0.001/call, more by tier". */
export function priceLabel(p: MonidPrice | undefined): string {
  if (!p) return "price not listed";
  const $ = (n: number) => `$${+n.toPrecision(4)}`;
  const base =
    p.type === "PER_RESULT" ? `${$(p.amount)}/result`
    : p.type === "PER_UNIT" ? `${$(p.amount)} per ${p.per && p.per !== 1 ? `${p.per} ` : ""}${p.unit ?? "unit"}${p.per && p.per !== 1 ? "s" : ""}`
    : `${$(p.amount)}/call`;
  const extra = p.type === "TIERED" ? ", more by tier" : "";
  return p.flatFee ? `${base} + ${$(p.flatFee)}${extra}` : base + extra;
}

export type MonidRunResult = { runId: string; status: string; output: unknown; httpStatus?: number };

/** Runs a tool. Async providers answer 202 and are polled until done (max ~30s). */
export async function run(provider: string, endpoint: string, input: unknown, signal?: AbortSignal): Promise<MonidRunResult> {
  type RunBody = { runId?: string; id?: string; status?: string; output?: unknown; error?: unknown; providerResponse?: { httpStatus?: number } };
  const first = await call<RunBody>("/v1/run", { body: { provider, endpoint, input: input ?? {} }, signal });
  let body = first.data;
  const runId = String(body.runId ?? body.id ?? "");
  const deadline = Date.now() + 30_000;
  while (runId && !isDone(body.status) && (first.status === 202 || body.status) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500));
    body = (await call<RunBody>(`/v1/runs/${encodeURIComponent(runId)}`, { signal, retry: true })).data;
  }
  const status = String(body.status ?? (first.status === 200 ? "COMPLETED" : "PENDING"));
  if (status === "FAILED") throw new MonidError(`Monid run failed: ${JSON.stringify(body.error ?? body.output ?? "").slice(0, 300)}`, 502);
  return { runId, status, output: body.output, httpStatus: body.providerResponse?.httpStatus };
}

const isDone = (s?: string) => s === "COMPLETED" || s === "FAILED";

export async function walletBalance(signal?: AbortSignal): Promise<{ value: number; currency: string } | null> {
  try {
    const { data } = await call<{ balance?: { value?: number | string; currency?: string } }>("/v1/wallet/balance", { signal, retry: true });
    const v = Number(data.balance?.value);
    return Number.isFinite(v) ? { value: v, currency: data.balance?.currency ?? "USD" } : null;
  } catch {
    return null;
  }
}

/**
 * Worst-case cost of one run, from the price discover/inspect reported, or null when
 * it can't be bounded. Per-result prices are counted at `assumedResults` results;
 * per-unit prices only when the unit is a result; tiered prices as base plus every tier.
 */
export function worstCaseCost(price: MonidPrice | undefined, assumedResults = 25): number | null {
  if (!price) return null;
  const flat = price.flatFee ?? 0;
  switch (price.type) {
    case "PER_CALL":
      return price.amount + flat;
    case "PER_RESULT":
      return price.amount * assumedResults + flat;
    case "PER_UNIT":
      return /^results?$/i.test(price.unit ?? "") ? price.amount * Math.ceil(assumedResults / (price.per ?? 1)) + flat : null;
    case "TIERED": {
      let total = price.amount + flat;
      for (const t of price.tiers ?? []) {
        const c = worstCaseCost(t, assumedResults);
        if (c === null) return null;
        total += c;
      }
      return total;
    }
    default:
      return null;
  }
}
