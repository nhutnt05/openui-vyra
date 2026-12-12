export type Txn = {
  id: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  merchant: string;
  /** Negative = money out, positive = money in. */
  amount: number;
  category: string;
};

export type Dataset = {
  owner: string;
  currency: string;
  /** Balance after the last transaction. */
  balance: number;
  txns: Txn[];
  source: "sample" | "upload";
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
