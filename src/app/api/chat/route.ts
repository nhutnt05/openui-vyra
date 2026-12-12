import librarySpec from "@/generated/spec.json";
import { pickDemo } from "@/lib/demo-responses";
import { searchTransactions } from "@/lib/finance/analytics";
import type { Dataset, Txn } from "@/lib/finance/types";
import { generateSystemPrompt, type LibrarySpec, type PromptOptions } from "@openuidev/lang-core";
import OpenAI from "openai";
import type {
  ChatCompletionContentPart,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

export const runtime = "nodejs";
export const maxDuration = 60;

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

  const chat: ChatCompletionMessageParam[] = [{ role: "system", content: SYSTEM_PROMPT }];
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
  const maxRounds = 4;
  for (let round = 0; round < maxRounds; round++) {
    const res = await client.chat.completions.create(
      {
        model: MODEL,
        messages,
        tools: TOOLS,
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
      if (text) write(text);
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
        out = c.name === "search_transactions" ? searchTransactions(ds, JSON.parse(c.args || "{}")) : { error: `Unknown tool ${c.name}` };
      } catch (e) {
        out = { error: e instanceof Error ? e.message : String(e) };
      }
      messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(out) });
    }
  }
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
