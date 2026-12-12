export function fmtMoney(n: number, currency = "USD", opts: { cents?: boolean; sign?: boolean } = {}) {
  const zeroDecimal = ["VND", "JPY", "KRW", "IDR"].includes(currency);
  const cents = !zeroDecimal && (opts.cents ?? Math.abs(n) < 100);
  const s = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(Math.abs(n));
  const sign = n < 0 ? "−" : opts.sign && n > 0 ? "+" : "";
  return sign + s;
}

export function fmtPct(n: number, digits = 0) {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}%`;
}

export function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
