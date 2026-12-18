import { AgentDataError, DATA_PROPERTIES, MAX_AGENT_TXNS, datasetFromAgent, packHandoff, type AgentData } from "@/lib/agent-bridge";
import { buildProfile, searchTransactions } from "@/lib/finance/analytics";
import { buildSampleDataset } from "@/lib/finance/sample-data";

/**
 * Vyra as a remote MCP server (Streamable HTTP, stateless, JSON responses).
 * Connect any MCP client to https://<host>/api/mcp.
 *
 * The tools only compute on the data the assistant sends in the same call: nothing is
 * stored, and no paid service (model, Monid) is called, so the endpoint needs no key.
 * To show the user their screens, open_in_vyra returns a link whose #fragment carries
 * the data into their browser; browsers don't send the fragment to the server.
 */

export const runtime = "nodejs";

const SERVER = { name: "vyra", title: "Vyra personal finance", version: "1.0.0" };
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_BODY = 2_000_000;

const INSTRUCTIONS = `Vyra turns a person's bank transactions into answers and interactive finance screens (spending map, affordability check, subscription audit, bill split, budget).
Use analyze_finances to read monthly income, spending by category, top merchants, subscriptions and to search transactions. Use open_in_vyra to give the user a link that opens Vyra in their browser with their data loaded and, optionally, a question already asked.
Get transactions from what the user gives you (pasted rows, a CSV, a PDF statement, receipts or emails you can read). Amounts: negative = money out, positive = money in. Nothing is stored on Vyra's server.`;

const TOOLS = [
  {
    name: "analyze_finances",
    title: "Analyze finances",
    description:
      "Summarize transactions the way Vyra does: balance, monthly income and spending, spending by category, top merchants of the last full month, recurring subscriptions and monthly averages. Optionally search the transactions. Without transactions or csv it analyzes Vyra's sample account (clearly marked), which is useful for a demo.",
    inputSchema: {
      type: "object",
      properties: {
        ...DATA_PROPERTIES,
        search: {
          type: "object",
          description: "Optional filter to list matching transactions",
          properties: {
            text: { type: "string", description: "Part of the merchant name" },
            category: { type: "string" },
            month: { type: "string", description: "YYYY-MM" },
            minAmount: { type: "number" },
            limit: { type: "number", description: "Rows to return, default 40" },
          },
        },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "open_in_vyra",
    title: "Open in Vyra",
    description:
      "Make a link that opens Vyra in the user's browser with these transactions loaded, and optionally asks Vyra a question so the right screen is drawn (e.g. \"Where did my money go last month?\", \"Can I afford a $1,199 iPhone on 12 months?\", \"Which subscriptions should I cancel?\", \"Plan my January budget\"). Give the link to the user. With only a question, the link asks it about the data already in their browser.",
    inputSchema: {
      type: "object",
      properties: {
        ...DATA_PROPERTIES,
        question: { type: "string", description: "Optional question for Vyra to answer with a screen when the link opens" },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS, DELETE",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
};

const json = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...CORS, ...(body === null ? {} : { "Content-Type": "application/json" }) } });

const rpcError = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** No server-initiated stream: this server is stateless. */
export async function GET() {
  return new Response("Vyra MCP endpoint. POST JSON-RPC here (Streamable HTTP).", { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST, OPTIONS" } });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(rpcError(null, -32600, `Request too large; send at most ${MAX_AGENT_TXNS} transactions.`), 413);
  let body: Rpc | Rpc[];
  try {
    body = JSON.parse(raw);
  } catch {
    return json(rpcError(null, -32700, "Parse error"), 400);
  }
  const origin = new URL(req.url).origin;
  const batch = Array.isArray(body);
  const messages: Rpc[] = Array.isArray(body) ? body : [body];
  const replies = (await Promise.all(messages.map((m) => handle(m, origin)))).filter((r) => r !== null);
  // Only notifications or responses: acknowledge with no body.
  if (!replies.length) return new Response(null, { status: 202, headers: CORS });
  return json(batch ? replies : replies[0]);
}

async function handle(msg: Rpc, origin: string): Promise<unknown | null> {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    // A response from the client (we never send requests) or garbage.
    return msg && "id" in msg && msg.method === undefined ? null : rpcError(msg?.id, -32600, "Invalid request");
  }
  const isNotification = msg.id === undefined;
  const ok = (result: unknown) => (isNotification ? null : { jsonrpc: "2.0", id: msg.id, result });
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return ok({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call":
      return ok(await callTool(String(msg.params?.name ?? ""), (msg.params?.arguments ?? {}) as Record<string, unknown>, origin));
    case "resources/list":
      return ok({ resources: [] });
    case "prompts/list":
      return ok({ prompts: [] });
    default:
      if (msg.method.startsWith("notifications/")) return null;
      return isNotification ? null : rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
  }
}

const text = (t: string, structured?: unknown, extra: unknown[] = []) => ({
  content: [{ type: "text", text: t }, ...extra],
  ...(structured ? { structuredContent: structured } : {}),
});
const toolError = (t: string) => ({ content: [{ type: "text", text: t }], isError: true });
const hasData = (a: AgentData) => (Array.isArray(a.transactions) && a.transactions.length > 0) || (typeof a.csv === "string" && a.csv.trim() !== "");

async function callTool(name: string, args: Record<string, unknown>, origin: string) {
  try {
    if (name === "analyze_finances") {
      const sample = !hasData(args as AgentData);
      const ds = sample ? buildSampleDataset() : datasetFromAgent(args as AgentData);
      const profile = buildProfile(ds);
      const search = args.search && typeof args.search === "object" ? searchTransactions(ds, args.search as Parameters<typeof searchTransactions>[1]) : undefined;
      const result = { account: sample ? "SAMPLE account (demo data, not the user's)" : "user data", transactionCount: ds.txns.length, profile, ...(search ? { search } : {}) };
      return text(JSON.stringify(result), result);
    }
    if (name === "open_in_vyra") {
      const question = typeof args.question === "string" ? args.question : undefined;
      const withData = hasData(args as AgentData);
      if (!withData && !question?.trim()) return toolError("Send transactions or csv, a question, or both.");
      const ds = withData ? datasetFromAgent(args as AgentData) : null;
      const url = `${origin}/#${await packHandoff(ds, question)}`;
      const what = ds ? `${ds.txns.length} transactions (${ds.txns[0].date} to ${ds.txns.at(-1)!.date})` : "the data already in the user's browser";
      const note = [
        `Open in Vyra: ${url}`,
        "",
        `Give the user this link as a clickable link, copied exactly. It loads ${what} into Vyra in their browser${question ? ` and asks: "${question.trim()}"` : ""}.`,
        "The data travels in the link's #fragment, which browsers don't send to the server; it is kept only in the user's browser.",
        url.length > 8000 ? `The link is long (${Math.round(url.length / 1000)} KB). If it gets cut off, send fewer transactions (e.g. the last 2–3 months) or have the user upload the CSV in Vyra.` : "",
      ].filter(Boolean);
      return text(note.join("\n"), { url, transactions: ds?.txns.length ?? 0, question: question ?? null }, [
        { type: "resource_link", uri: url, name: "Open in Vyra", mimeType: "text/html", description: `Vyra with ${what}` },
      ]);
    }
    return toolError(`Unknown tool: ${name}`);
  } catch (e) {
    if (e instanceof AgentDataError) return toolError(e.message);
    return toolError(`Vyra couldn't run ${name}: ${(e as Error).message}`);
  }
}
