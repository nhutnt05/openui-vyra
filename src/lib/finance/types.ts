export type Txn = {
  id: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  merchant: string;
  /** Negative = money out, positive = money in. */
  amount: number;
  category: string;
  /** Set when the category came from a Monid lookup (not the keyword rules). */
  catSource?: "monid";
  /** Short evidence for that category, and the page it came from. */
  catNote?: string;
  catUrl?: string;
};

export type Dataset = {
  owner: string;
  currency: string;
  /** Balance after the last transaction. */
  balance: number;
  txns: Txn[];
  /** "agent": sent by an AI assistant through MCP, a Vyra link or WebMCP. */
  source: "sample" | "upload" | "agent";
};

export type Subscription = {
  name: string;
  amount: number;
  category: string;
  kind: string;
  lastCharge: string;
  months: number;
};

export type MonthSummary = {
  month: string; // YYYY-MM
  income: number;
  spend: number;
  byCategory: Record<string, number>;
};
