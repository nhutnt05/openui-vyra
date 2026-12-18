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

async function call<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<{ status: number; data: T }> {
  const res = await fetch(`${BASE}${path}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: {
      Authorization: `Bearer ${process.env.MONID_API_KEY}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: init.signal,
  });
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

export type MonidPrice = { type?: string; amount?: number; flatFee?: number; currency?: string };
export type MonidTool = { provider: string; providerName?: string; endpoint: string; description?: string; price?: MonidPrice };

export async function discover(query: string, limit = 8, signal?: AbortSignal): Promise<MonidTool[]> {
  const { data } = await call<{ results?: MonidTool[] }>("/v1/discover", {
    body: { query, limit: Math.min(Math.max(Math.round(limit), 1), 20) },
    signal,
  });
  return Array.isArray(data.results) ? data.results : [];
}

export async function inspect(provider: string, endpoint: string, signal?: AbortSignal): Promise<unknown> {
  const { data } = await call<unknown>("/v1/inspect", { body: { provider, endpoint }, signal });
  return data;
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
    body = (await call<RunBody>(`/v1/runs/${encodeURIComponent(runId)}`, { signal })).data;
  }
  const status = String(body.status ?? (first.status === 200 ? "COMPLETED" : "PENDING"));
  if (status === "FAILED") throw new MonidError(`Monid run failed: ${JSON.stringify(body.error ?? body.output ?? "").slice(0, 300)}`, 502);
  return { runId, status, output: body.output, httpStatus: body.providerResponse?.httpStatus };
}

const isDone = (s?: string) => s === "COMPLETED" || s === "FAILED";

export async function walletBalance(signal?: AbortSignal): Promise<{ value: number; currency: string } | null> {
  try {
    const { data } = await call<{ balance?: { value?: number | string; currency?: string } }>("/v1/wallet/balance", { signal });
    const v = Number(data.balance?.value);
    return Number.isFinite(v) ? { value: v, currency: data.balance?.currency ?? "USD" } : null;
  } catch {
    return null;
  }
}

/**
 * Worst-case cost of one run, from the price discover/inspect reported.
 * PER_RESULT tools are counted at `assumedResults` results, so the cap stays conservative.
 */
export function worstCaseCost(price: MonidPrice | undefined, assumedResults = 25): number | null {
  if (!price || typeof price.amount !== "number") return null;
  const flat = typeof price.flatFee === "number" ? price.flatFee : 0;
  return price.type === "PER_RESULT" ? flat + price.amount * assumedResults : price.amount + flat;
}
