import librarySpec from "@/generated/spec.json";
import { pickDemo } from "@/lib/demo-responses";
import { searchTransactions } from "@/lib/finance/analytics";
import type { Dataset, Txn } from "@/lib/finance/types";
import * as monid from "@/lib/monid";
import { encodeFrame, type Frame } from "@/lib/monid-frames";
import { generateSystemPrompt, type LibrarySpec, type PromptOptions } from "@openuidev/lang-core";
import OpenAI from "openai";
import type {
  ChatCompletionContentPart,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

export const runtime = "nodejs";
export const maxDuration = 180;

const { promptOptions, ...library } = librarySpec as unknown as LibrarySpec & { promptOptions?: PromptOptions };
const SYSTEM_PROMPT = generateSystemPrompt({
  cloud: true,
  library,
  promptOptions: {
    preamble: promptOptions?.preamble,
    additionalRules: promptOptions?.additionalRules,
    examples: promptOptions?.examples,
  },
});

const MODEL = process.env.VYRA_MODEL || "google/gemini-4-hydrogen-free";

type InMessage = { role: "user" | "assistant"; content: string; image?: string };
type Body = {
  messages?: InMessage[];
  data?: { profile: unknown; txns: Txn[]; currency: string };
};

const TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_transactions",
      description:
        "Look up the user's individual transactions when the summary in <data> isn't enough (a specific merchant, a month's charges, large purchases). Amounts are negative for money out.",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string", description: "Merchant name contains this text" },
          category: { type: "string" },
          month: { type: "string", description: "YYYY-MM" },
          minAmount: { type: "number", description: "Only charges at least this large (absolute value)" },
          limit: { type: "number" },
        },
      },
    },
  },
];

const MONID_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "monid_discover",
      description:
        "Search the Monid tool catalog (paid data APIs for agents) in plain language, e.g. \"product price comparison across retailers\". Free. Returns provider, endpoint, description and price per tool.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" }, limit: { type: "number", description: "1–20, default 8" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "monid_inspect",
      description: "Get one Monid tool's input schema and price before running it. Free.",
      parameters: {
        type: "object",
        properties: { provider: { type: "string" }, endpoint: { type: "string" } },
        required: ["provider", "endpoint"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "monid_run",
      description:
        "Run a Monid tool found with monid_discover in this turn. Costs money from a small per-question budget, so run only what the answer needs (usually one call). Returns runId and output; pass the runId to PriceCompare.",
      parameters: {
        type: "object",
        properties: {
          provider: { type: "string" },
          endpoint: { type: "string" },
          input: {
            type: "object",
            description:
              'Input shaped like the `input` schema from monid_inspect, each part under its key, e.g. {"queryParams":{"q":"iPhone 18 Pro"}} or {"body":{"query":"…"}}',
          },
        },
        required: ["provider", "endpoint", "input"],
      },
    },
  },
];

const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);
const MONID_BUDGET = () => num(process.env.MONID_MAX_USD_PER_QUESTION, 0.05);
const MONID_MAX_RUNS = () => num(process.env.MONID_MAX_RUNS_PER_QUESTION, 3);
const MONID_ALLOWED = () =>
  (process.env.MONID_ALLOWED_PROVIDERS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const messages = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  const last = messages.at(-1);
  if (!last || last.role !== "user" || typeof last.content !== "string") {
    return Response.json({ error: { message: "messages must end with a user message" } }, { status: 400 });
  }

  const apiKey = process.env.THESYS_API_KEY;
  if (!apiKey) return demoStream(last.content);

  const ds: Dataset = {
    owner: "user",
    currency: body.data?.currency ?? "USD",
    balance: 0,
    txns: Array.isArray(body.data?.txns) ? body.data!.txns.slice(-3000) : [],
    source: "upload",
  };

  const chat: ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "system",
      content: monid.monidEnabled()
        ? `Monid live tools: AVAILABLE. Budget for this question: $${MONID_BUDGET()} and at most ${MONID_MAX_RUNS()} runs.`
        : "Monid live tools: UNAVAILABLE in this deployment. Do not use PriceCompare or ToolReceipt; use the price the user gave or a typical list price.",
    },
  ];
  messages.forEach((m, i) => {
    if (m.role === "assistant") {
      chat.push({ role: "assistant", content: String(m.content).slice(0, 6000) });
      return;
    }
    const isLast = i === messages.length - 1;
    const text = isLast
      ? `<data>\n${JSON.stringify(body.data?.profile ?? {})}\n</data>\n\n${m.content}`
      : String(m.content);
    if (isLast && typeof m.image === "string" && m.image.startsWith("data:image/")) {
      const parts: ChatCompletionContentPart[] = [
        { type: "text", text: `${text}\n\n(The attached photo is a receipt or bill.)` },
        { type: "image_url", image_url: { url: m.image } },
      ];
      chat.push({ role: "user", content: parts });
    } else {
      chat.push({ role: "user", content: text });
    }
  });

  const client = new OpenAI({ baseURL: "https://api.thesys.dev/v1", apiKey });
  const encoder = new TextEncoder();

  let settle!: (error?: unknown) => void;
  const started = new Promise<unknown>((resolve) => (settle = resolve));

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (s: string) => {
        settle();
        controller.enqueue(encoder.encode(s));
      };
      try {
        await runToolLoop(client, chat, ds, write, req.signal);
      } catch (err) {
        settle(err);
        if (!req.signal.aborted) write(`\n\u0000${errorMessage(err)}`);
      } finally {
        settle();
        controller.close();
      }
    },
  });

  const error = await started;
  if (error) {
    const status = (error as { status?: number }).status ?? 500;
    return Response.json({ error: { message: errorMessage(error) } }, { status });
  }
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform", "x-vyra-mode": "live" },
  });
}

async function runToolLoop(
  client: OpenAI,
  messages: ChatCompletionMessageParam[],
  ds: Dataset,
  write: (s: string) => void,
  signal: AbortSignal,
) {
  const monidOn = monid.monidEnabled();
  const tools = monidOn ? [...TOOLS, ...MONID_TOOLS] : TOOLS;
  const state: MonidState = { known: new Map(), spent: 0, runs: 0, walletBefore: undefined };
  const frame = (f: Frame) => write(encodeFrame(f));
  const t0 = Date.now();
  let program = "";
  try {
    await loop();
    // A model can end the loop without drawing anything (e.g. after tools failed). Ask once more for the screen.
    if (!/root\s*=/.test(program) && !signal.aborted) {
      messages.push({
        role: "system",
        content:
          "Now write the OpenUI Lang program for the screen, starting with root = Screen(...). Use what you already have; if a tool failed, say so in one Insight and fall back to the user's own numbers. Do not call tools.",
      });
      const res = await client.chat.completions.create({ model: MODEL, messages, tools, tool_choice: "none", stream: true }, { signal });
      for await (const chunk of res) {
        const text = chunk.choices[0]?.delta?.content;
        if (text) write(text);
      }
    }
  } finally {
    if (state.runs > 0 && !signal.aborted) {
      const after = await monid.walletBalance(signal);
      frame({
        type: "monid_wallet",
        before: state.walletBefore?.value ?? null,
        after: after?.value ?? null,
        currency: after?.currency ?? state.walletBefore?.currency ?? "USD",
      });
    }
  }

  async function loop() {
  const maxRounds = monidOn ? 7 : 4;
  for (let round = 0; round < maxRounds; round++) {
    const res = await client.chat.completions.create(
      {
        model: MODEL,
        messages,
        tools,
        stream: true,
        ...(round === maxRounds - 1 ? { tool_choice: "none" as const } : {}),
      },
      { signal },
    );
    const calls: { id: string; name: string; args: string }[] = [];
    for await (const chunk of res) {
      const choice = chunk.choices[0];
      for (const d of choice?.delta?.tool_calls ?? []) {
        const c = (calls[d.index ?? 0] ??= { id: "", name: "", args: "" });
        if (d.id) c.id = d.id;
        if (d.function?.name) c.name = d.function.name;
        if (d.function?.arguments) c.args += d.function.arguments;
      }
      const text = choice?.delta?.content;
      if (text) {
        program += text;
        write(text);
      }
    }
    const ready = calls.filter((c) => c?.id && c.name);
    if (!ready.length) return;
    messages.push({
      role: "assistant",
      content: null,
      tool_calls: ready.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: c.args || "{}" } })),
    });
    for (const c of ready) {
      let out: unknown;
      try {
        const args = JSON.parse(c.args || "{}");
        const step = () => frame({ ...describeStep(c.name, args, state), at: Date.now() - t0 });
        // A paid run only becomes a step once it has passed the spending guards (runMonidTool calls step).
        if (c.name !== "monid_run") step();
        if (c.name === "search_transactions") out = searchTransactions(ds, args);
        else if (monidOn && c.name.startsWith("monid_")) out = await runMonidTool(c.name, args, state, frame, signal, step);
        else out = { error: `Unknown tool ${c.name}` };
      } catch (e) {
        out = { error: e instanceof Error ? e.message : String(e) };
      }
      messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(out).slice(0, 14000) });
    }
  }
  }
}

type MonidState = {
  /** Tools seen via discover/inspect in this question, keyed "provider endpoint", with their listed price. */
  known: Map<string, monid.MonidTool>;
  spent: number;
  runs: number;
  walletBefore: { value: number; currency: string } | null | undefined;
};

/** A plain-language line for the live step list. */
function describeStep(
  name: string,
  a: { text?: string; category?: string; month?: string; query?: string; provider?: string; endpoint?: string },
  state: MonidState,
): { type: "step"; kind: "data" | "monid"; label: string; detail?: string } {
  if (name === "search_transactions") {
    const detail = [a.text && `“${a.text}”`, a.category, a.month].filter(Boolean).join(", ");
    return { type: "step", kind: "data", label: "Searching your transactions", detail: detail || undefined };
  }
  if (name === "monid_discover") return { type: "step", kind: "monid", label: "Finding a tool on Monid", detail: a.query ? `“${a.query}”` : undefined };
  const tool = state.known.get(toolKey(a.provider, a.endpoint));
  const who = tool?.providerName ?? String(a.provider ?? "tool");
  if (name === "monid_inspect") return { type: "step", kind: "monid", label: `Checking ${who}`, detail: "price and inputs" };
  if (name === "monid_run") return { type: "step", kind: "monid", label: `Running ${who}`, detail: priceLabel(tool?.price) };
  return { type: "step", kind: "data", label: name };
}

const toolKey = (provider: unknown, endpoint: unknown) => `${String(provider).toLowerCase()} ${String(endpoint)}`;

const priceLabel = monid.priceLabel;

/** Executes a monid_* tool call. Runs are refused unless the tool was discovered this turn and fits the budget. */
async function runMonidTool(
  name: string,
  args: { query?: string; limit?: number; provider?: string; endpoint?: string; input?: unknown },
  state: MonidState,
  frame: (f: Frame) => void,
  signal: AbortSignal,
  step: () => void = () => {},
): Promise<unknown> {
  if (name === "monid_discover") {
    const results = await monid.discover(String(args.query ?? ""), args.limit ?? 8, signal);
    for (const t of results) state.known.set(toolKey(t.provider, t.endpoint), t);
    return {
      results: results.map((t) => ({
        provider: t.provider,
        endpoint: t.endpoint,
        description: t.description?.slice(0, 300),
        price: priceLabel(t.price),
      })),
    };
  }
  if (name === "monid_inspect") {
    const detail = await monid.inspect(String(args.provider), String(args.endpoint), signal);
    const k = toolKey(args.provider, args.endpoint);
    const prev = state.known.get(k);
    if (prev && detail.price) state.known.set(k, { ...prev, price: detail.price });
    return {
      provider: detail.provider,
      endpoint: detail.endpoint,
      description: detail.description,
      summary: detail.summary,
      price: priceLabel(detail.price ?? prev?.price),
      priceNotes: detail.priceNotes,
      input: detail.input,
    };
  }
  if (name === "monid_run") {
    const provider = String(args.provider ?? "");
    const endpoint = String(args.endpoint ?? "");
    const tool = state.known.get(toolKey(provider, endpoint));
    const cost = monid.worstCaseCost(tool?.price);
    const allowed = MONID_ALLOWED();
    const refuse = (reason: string) => {
      frame({ type: "monid_blocked", provider, endpoint, reason });
      return { error: `Not run: ${reason}` };
    };
    if (!tool) return refuse("call monid_discover first and pick a tool from its results");
    if (allowed.length && !allowed.includes(provider.toLowerCase())) return refuse(`provider ${provider} is not on this app's allowlist`);
    if (cost === null) return refuse("its price has no upper bound Vyra can check (not listed, or billed per unit), so the spending cap can't be enforced");
    if (state.runs >= MONID_MAX_RUNS()) return refuse(`run limit of ${MONID_MAX_RUNS()} per question reached`);
    if (state.spent + cost > MONID_BUDGET() + 1e-9) return refuse(`would cost up to $${cost.toFixed(4)}, over the $${MONID_BUDGET()} budget for this question`);
    if (state.walletBefore === undefined) state.walletBefore = await monid.walletBalance(signal);
    step();
    const t0 = Date.now();
    state.runs += 1;
    state.spent += cost;
    let r: monid.MonidRunResult;
    try {
      r = await monid.run(provider, endpoint, args.input ?? {}, signal);
    } catch (e) {
      // Monid doesn't bill failed runs, so give the budget back; the attempt still counts toward the run limit.
      state.spent -= cost;
      const reason = `run failed: ${(e as Error).message}`.slice(0, 240);
      frame({ type: "monid_blocked", provider, endpoint, reason });
      return { error: `${reason}. Check the input against monid_inspect, or try another tool.` };
    }
    const output = typeof r.output === "string" ? r.output : JSON.stringify(r.output ?? null);
    frame({
      type: "monid_run",
      runId: r.runId,
      provider,
      providerName: tool.providerName,
      endpoint,
      cost,
      priceLabel: priceLabel(tool.price),
      status: r.status,
      output: output.slice(0, 40000),
      ms: Date.now() - t0,
    });
    return { runId: r.runId, status: r.status, output: output.slice(0, 12000) };
  }
  return { error: `Unknown tool ${name}` };
}

function errorMessage(err: unknown): string {
  const e = err as { error?: { message?: string }; message?: string };
  return e?.error?.message ?? e?.message ?? String(err);
}

/** No API key: replay a recorded screen, streamed in small chunks like a real model. */
function demoStream(question: string) {
  const program = pickDemo(question);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      await sleep(350);
      for (let i = 0; i < program.length; i += 14) {
        controller.enqueue(encoder.encode(program.slice(i, i + 14)));
        await sleep(16);
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache", "x-vyra-mode": "demo" },
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
