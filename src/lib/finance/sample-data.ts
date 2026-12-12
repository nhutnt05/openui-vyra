import type { Dataset, Txn } from "./types";

/** Deterministic PRNG so the sample account looks the same on every load. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();

/**
 * Alex Chen, product designer. Jun 1 – Dec 11, 2026.
 * Built-in stories the app can find: Dining jumped in November, two streaming
 * services + an unused Peloton app next to a gym, a pricey August trip.
 */
export function buildSampleDataset(): Dataset {
  const rand = mulberry32(20261212);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
  const between = (lo: number, hi: number) => Math.round((lo + rand() * (hi - lo)) * 100) / 100;
  const txns: Omit<Txn, "id">[] = [];
  const add = (date: string, merchant: string, amount: number, category: string) =>
    txns.push({ date, merchant, amount: Math.round(amount * 100) / 100, category });

  const END = { y: 2026, m: 12, d: 11 };
  const months: [number, number][] = [
    [2026, 6], [2026, 7], [2026, 8], [2026, 9], [2026, 10], [2026, 11], [2026, 12],
  ];

  const subs: [string, number, number, string][] = [
    // name, amount, day of month, category
    ["Netflix", 15.49, 3, "Subscriptions"],
    ["Spotify", 11.99, 7, "Subscriptions"],
    ["iCloud+ Storage", 2.99, 9, "Subscriptions"],
    ["ChatGPT Plus", 20, 12, "Subscriptions"],
    ["Adobe Creative Cloud", 59.99, 14, "Subscriptions"],
    ["Peloton App", 12.99, 16, "Subscriptions"],
    ["Hulu", 7.99, 19, "Subscriptions"],
    ["Duolingo Super", 12.99, 21, "Subscriptions"],
    ["NYTimes Digital", 17, 23, "Subscriptions"],
    ["Audible", 14.95, 26, "Subscriptions"],
    ["Planet Fitness", 24.99, 5, "Fitness"],
  ];

  for (const [y, m] of months) {
    const last = y === END.y && m === END.m ? END.d : daysIn(y, m);
    const has = (d: number) => d <= last;
    const nov = m === 11;
    const dec = m === 12;

    // Income: semi-monthly payroll + occasional freelance
    if (has(1)) add(iso(y, m, 1), "Payroll · Lumen Studio", 2650, "Income");
    if (has(15)) add(iso(y, m, 15), "Payroll · Lumen Studio", 2650, "Income");
    if ((m === 7 || m === 10) && has(22)) add(iso(y, m, 22), "Freelance invoice · Kite Labs", 1200, "Income");

    // Fixed bills
    if (has(1)) add(iso(y, m, 1), "Rent · Parkside Apartments", -1850, "Housing");
    if (has(8)) add(iso(y, m, 8), "Con Edison Electric", -between(58, 96) - (m === 7 || m === 8 ? 40 : 0), "Utilities");
    if (has(10)) add(iso(y, m, 10), "Verizon Fios Internet", -65, "Utilities");
    if (has(18)) add(iso(y, m, 18), "T-Mobile Phone", -45, "Utilities");
    if (has(2)) add(iso(y, m, 2), "MTA Metro Card", -132, "Transport");

    for (const [name, amt, day, cat] of subs) if (has(day)) add(iso(y, m, day), name, -amt, cat);

    // Groceries ~weekly
    for (let d = 3; d <= last; d += 7) {
      add(iso(y, m, d), pick(["Trader Joe's", "Trader Joe's", "Whole Foods Market", "Union Square Greenmarket"]), -between(48, 112), "Groceries");
    }
    // Coffee
    const coffeeCount = 10 + Math.floor(rand() * 5) + (nov ? 3 : 0);
    for (let i = 0; i < coffeeCount; i++) {
      const d = 1 + Math.floor(rand() * last);
      add(iso(y, m, d), pick(["Blue Bottle Coffee", "Starbucks", "Starbucks", "Joe Coffee"]), -between(4.75, 7.4), "Coffee");
    }
    // Dining — November spikes (holiday dinners, delivery)
    const diningCount = nov ? 22 : dec ? 7 : 11 + Math.floor(rand() * 3);
    for (let i = 0; i < diningCount; i++) {
      const d = 1 + Math.floor(rand() * last);
      const place = pick(["Sweetgreen", "Chipotle", "Uber Eats", "Uber Eats", "DoorDash", "Pho Bang", "Joe's Pizza", "Ramen Nakamura", "Shake Shack", "Le Bistro Grill"]);
      const big = place === "Le Bistro Grill" || place === "Ramen Nakamura";
      add(iso(y, m, d), place, -(big ? between(38, 96) : between(12, 34)) * (nov && rand() < 0.3 ? 2.2 : 1), "Dining");
    }
    // Rides
    const rides = 4 + Math.floor(rand() * 4) + (nov ? 3 : 0);
    for (let i = 0; i < rides; i++) {
      const d = 1 + Math.floor(rand() * last);
      add(iso(y, m, d), pick(["Uber", "Lyft", "Uber"]), -between(11, 38), "Transport");
    }
    // Shopping
    const shops = 3 + Math.floor(rand() * 3) + (nov ? 3 : 0);
    for (let i = 0; i < shops; i++) {
      const d = 1 + Math.floor(rand() * last);
      const s = pick(["Amazon", "Amazon", "Target", "Uniqlo", "IKEA"]);
      add(iso(y, m, d), s, -(s === "IKEA" ? between(60, 180) : between(14, 88)), "Shopping");
    }
    if (nov && has(28)) add(iso(y, m, 28), "Best Buy · Black Friday", -349.99, "Shopping");
    // Entertainment
    if (has(13)) add(iso(y, m, 13), pick(["AMC Theatres", "Ticketmaster", "MoMA"]), -between(18, 64), "Entertainment");
    // Health
    if (rand() < 0.6 && has(20)) add(iso(y, m, 20), "CVS Pharmacy", -between(9, 42), "Health");
    // Gifts in Nov/Dec
    if (nov && has(25)) add(iso(y, m, 25), "Etsy · gifts", -142.5, "Gifts");
    if (dec && has(6)) add(iso(y, m, 6), "Etsy · gifts", -86.2, "Gifts");
  }

  // August trip to Lisbon
  add("2026-07-28", "TAP Air Portugal", -612.4, "Travel");
  add("2026-08-14", "Airbnb · Lisbon", -540, "Travel");
  add("2026-08-16", "Time Out Market Lisboa", -48.3, "Dining");
  add("2026-08-17", "Uber · Lisbon", -21.1, "Transport");

  txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const withIds: Txn[] = txns.map((t, i) => ({ ...t, id: `t${i}` }));
  const start = 6200;
  const balance = Math.round((start + withIds.reduce((s, t) => s + t.amount, 0)) * 100) / 100;
  return { owner: "Alex", currency: "USD", balance, txns: withIds, source: "sample" };
}
