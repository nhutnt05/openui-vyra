/**
 * Shared by the MCP server (/api/mcp), the browser handoff link and WebMCP:
 * turns transactions an AI assistant sends into a Vyra dataset, and packs a dataset
 * (plus an optional question) into a link fragment that never reaches the server.
 */
import { parseAmount, parseDate, parseStatementCsv } from "./finance/analytics";
import { CATEGORIES, categorize } from "./finance/categories";
import type { Dataset, Txn } from "./finance/types";

/** Most rows one call or link may carry. Larger statements: upload the CSV in the app. */
export const MAX_AGENT_TXNS = 2000;

export const AGENT_CATEGORIES = Object.keys(CATEGORIES);

export type AgentTxn = { date: string; description: string; amount: number | string; category?: string };
export type AgentData = { transactions?: AgentTxn[]; csv?: string; currency?: string; owner?: string; balance?: number };

/** JSON Schema of one transaction, used by the MCP and WebMCP tool definitions. */
export const TXN_SCHEMA = {
  type: "object",
  properties: {
    date: { type: "string", description: "Date of the transaction, YYYY-MM-DD preferred (DD/MM/YYYY and MM/DD/YYYY are read too)" },
    description: { type: "string", description: "Merchant or description as it appears on the statement" },
    amount: { type: "number", description: "Negative for money out (spending), positive for money in (income, refunds)" },
    category: { type: "string", enum: AGENT_CATEGORIES, description: "Optional; Vyra categorizes by merchant when left out" },
  },
  required: ["date", "description", "amount"],
} as const;

/** JSON Schema properties for the data part of a tool's input. */
export const DATA_PROPERTIES = {
  transactions: { type: "array", items: TXN_SCHEMA, maxItems: MAX_AGENT_TXNS, description: "The user's transactions. Give these or csv." },
  csv: { type: "string", description: "A bank statement export as CSV text with date, description and amount (or debit/credit) columns. Give this or transactions." },
  currency: { type: "string", description: "ISO currency code, default USD (VND, EUR… also work)" },
  owner: { type: "string", description: "First name to greet the user with" },
  balance: { type: "number", description: "Current account balance, if known" },
} as const;

const r2 = (n: number) => Math.round(n * 100) / 100;

export class AgentDataError extends Error {}

/** Builds a dataset from what an assistant sent. Throws AgentDataError with a message the assistant can act on. */
export function datasetFromAgent(input: AgentData): Dataset {
  const currency = /^[A-Za-z]{3}$/.test(input.currency ?? "") ? input.currency!.toUpperCase() : "USD";
  let ds: Dataset;
  if (typeof input.csv === "string" && input.csv.trim()) {
    try {
      ds = parseStatementCsv(input.csv, currency);
    } catch (e) {
      throw new AgentDataError(`The CSV couldn't be read: ${(e as Error).message}`);
    }
    ds.txns = ds.txns.slice(-MAX_AGENT_TXNS);
  } else if (Array.isArray(input.transactions) && input.transactions.length) {
    const rows = input.transactions.slice(-MAX_AGENT_TXNS);
    const txns: Txn[] = [];
    const skipped: number[] = [];
    rows.forEach((t, i) => {
      const date = typeof t?.date === "string" ? parseDate(t.date) : null;
      const amount = typeof t?.amount === "number" ? t.amount : parseAmount(String(t?.amount ?? ""));
      const merchant = String(t?.description ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
      if (!date || amount === null || !Number.isFinite(amount) || amount === 0 || !merchant) {
        skipped.push(i);
        return;
      }
      const category = typeof t.category === "string" && t.category in CATEGORIES ? t.category : categorize(merchant, amount);
      txns.push({ id: `a${i}`, date, merchant, amount: r2(amount), category });
    });
    if (!txns.length) throw new AgentDataError("None of the transactions could be read. Each needs date, description and a non-zero amount.");
    if (skipped.length > rows.length / 2) {
      throw new AgentDataError(`${skipped.length} of ${rows.length} transactions are missing a date, description or amount (first bad row: #${skipped[0]}).`);
    }
    txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const net = txns.reduce((a, t) => a + t.amount, 0);
    ds = { owner: "you", currency, balance: r2(Math.max(net, 0)), txns, source: "agent" };
  } else {
    throw new AgentDataError("Send transactions (an array) or csv (text).");
  }
  return {
    ...ds,
    source: "agent",
    owner: typeof input.owner === "string" && input.owner.trim() ? input.owner.trim().slice(0, 30) : "you",
    balance: typeof input.balance === "number" && Number.isFinite(input.balance) ? r2(input.balance) : ds.balance,
  };
}

/* ---------- Handoff link: #vyra=<deflate-raw, base64url> ---------- */

type Packed = { v: 1; c: string; o: string; b: number; t: [string, string, number, string][]; q?: string };

const b64url = {
  encode(bytes: Uint8Array) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  decode(s: string) {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  },
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** The fragment for a link that loads `ds` (and asks `question`) in the user's browser. */
export async function packHandoff(ds: Dataset | null, question?: string): Promise<string> {
  const packed: Partial<Packed> = { v: 1 };
  if (ds) Object.assign(packed, { c: ds.currency, o: ds.owner, b: ds.balance, t: ds.txns.map((t) => [t.date, t.merchant, t.amount, t.category]) });
  if (question?.trim()) packed.q = question.trim().slice(0, 500);
  const z = await pipe(new TextEncoder().encode(JSON.stringify(packed)), new CompressionStream("deflate-raw"));
  return `vyra=${b64url.encode(z)}`;
}

/** Reads a handoff fragment. Returns null when there is none; throws when it's damaged. */
export async function unpackHandoff(hash: string): Promise<{ ds: Dataset | null; question: string | null } | null> {
  const m = hash.match(/[#&]?vyra=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  const json = new TextDecoder().decode(await pipe(b64url.decode(m[1]), new DecompressionStream("deflate-raw")));
  const p = JSON.parse(json) as Partial<Packed>;
  if (p.v !== 1) throw new Error("This Vyra link is from a newer version.");
  const question = typeof p.q === "string" && p.q.trim() ? p.q.trim().slice(0, 500) : null;
  if (!Array.isArray(p.t)) return { ds: null, question };
  // Re-validate: the link may have been edited by hand.
  const ds = datasetFromAgent({
    transactions: p.t.map(([date, description, amount, category]) => ({ date, description, amount, category })),
    currency: p.c,
    owner: p.o,
    balance: p.b,
  });
  return { ds, question };
}
