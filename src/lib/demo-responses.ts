/**
 * Recorded screens for demo mode (no THESYS_API_KEY). They are streamed exactly
 * like a model response, so the app can be tried without a key. They were
 * written for the sample account (Alex, Jun–Dec 2026).
 */
type Demo = { match: RegExp; program: string };

export const DEMOS: Demo[] = [
  {
    match: /walk me through cancel|help me cancel/i,
    program: `root = Screen("Cancel 3 subscriptions", [kpis, plan, next], "About 5 minutes for $431 a year back")
kpis = Kpis([Kpi("Monthly savings", "$35.93", "from next billing date", "good"), Kpi("Per year", "$431", null, "good")])
plan = CancelPlan([Cancel("Peloton App", ["If billed by Apple: Settings → your name → Subscriptions → Peloton → Cancel", "Otherwise: onepeloton.com → Profile → Subscriptions → Cancel"], null, null, null, null, null, "You keep Planet Fitness for workouts"), Cancel("Hulu", ["Sign in at hulu.com and open Account", "Select Cancel Your Subscription and confirm"], null, null, null, null, null, "Netflix covers the same shows for you"), Cancel("Audible", ["Sign in at audible.com on a computer", "Open Account Details → Cancel membership"], null, null, null, null, null, "Use your remaining credits first: they expire when you cancel")])
next = NextSteps([Step("Budget the savings", "Plan a January budget that moves subscription savings into Savings"), Step("Check again next month", "Show my Subscriptions transactions")])`,
  },
  {
    match: /where|spend|went|november|dining|money go/i,
    program: `root = Screen("November spending", [kpis, map, why, trend, next], "You spent $4,823 — 33% more than October")
kpis = Kpis([Kpi("Spent", "$4,823", "vs $3,639 in Oct", "bad"), Kpi("Dining", "$933", "+198% vs Oct", "bad"), Kpi("Left over", "$477", "of $5,300 income", "neutral")])
map = SpendingMap("2026-11", "Dining")
why = Insight("Dining tripled in November", "Dining hit $933, up from $313 in October. Le Bistro Grill (4 visits, $334) and Joe's Pizza (7 orders, $202) drove most of it.", "warn")
trend = Trend("Dining", 6, "Dining by month")
next = NextSteps([Step("Set a dining limit", "Plan a budget for January with a lower dining limit"), Step("Show dining charges", "Show my dining transactions in November"), Step("Cut subscriptions", "Which subscriptions should I cancel?")])`,
  },
  {
    match: /afford|iphone|buy|purchase|installment|trả góp/i,
    program: `root = Screen("Can you afford an iPhone?", [kpis, check, tip, next], "You usually have $1,679 left each month")
kpis = Kpis([Kpi("Balance", "$15,259", "as of Dec 11", "neutral"), Kpi("Spare cash / mo", "$1,679", "avg Sep–Nov", "good"), Kpi("Price", "$1,199", "iPhone 18 Pro", "neutral")])
check = AffordabilityCheck("iPhone 18 Pro", 1199, 12, 0, 0)
tip = Insight("0% over 12 months is the sweet spot", "At $99.92/mo the phone takes 6% of your spare cash and your balance never drops below your 3-month cushion. Paying cash is fine too — you'd still have $14,060.", "good")
next = NextSteps([Step("Compare with a MacBook", "Can I afford a $2,499 MacBook Pro on 24 months at 0%?"), Step("Free up $100/mo", "Where can I free up $100 a month?")])`,
  },
  {
    match: /subscri|cancel|recurring|netflix/i,
    program: `root = Screen("Your subscriptions", [kpis, audit, overlap, next], "11 services quietly cost $201 a month")
kpis = Kpis([Kpi("Monthly", "$201.37", "11 services", "neutral"), Kpi("Per year", "$2,416", null, "bad"), Kpi("Easy savings", "$35.93/mo", "3 overlaps", "good")])
audit = SubscriptionAudit([Suggest("Peloton App", "You also pay Planet Fitness — two fitness memberships"), Suggest("Hulu", "Overlaps with Netflix for streaming"), Suggest("Audible", "Overlaps with Spotify, which includes audiobooks")], "Tap any service to keep or cancel it")
overlap = Insight("Three pairs do the same job", "Fitness (Planet Fitness + Peloton), streaming (Netflix + Hulu) and audio (Spotify + Audible). Dropping one of each saves $431 a year.", "warn")
next = NextSteps([Step("Budget the savings", "Plan a January budget that moves subscription savings into Savings"), Step("Show all recurring", "Show my Subscriptions transactions")])`,
  },
  {
    match: /split|bill|receipt|dinner|hóa đơn|chia/i,
    program: `root = Screen("Split: Ramen Nakamura", [split, next], "4 people · $112.50 before tax and tip")
split = BillSplit("Ramen Nakamura", [Item("Tonkotsu ramen", 18.5), Item("Spicy miso ramen", 19), Item("Shoyu ramen", 17.5), Item("Vegan ramen", 17), Item("Gyoza", 9.5, 2), Item("Karaage", 12), Item("Sapporo", 19, 2)], ["You", "Minh", "Lan", "Jordan"], 8.875, 18)
next = NextSteps([Step("How's my dining budget?", "How much have I spent on dining this month?"), Step("Split another bill", "Split a $64 pizza order between me and 2 friends")])`,
  },
  {
    match: /budget|plan|january|ngân sách|save/i,
    program: `root = Screen("January 2027 budget", [kpis, plan, note, next], "Built from November's actual spending, with dining and shopping trimmed")
kpis = Kpis([Kpi("Income", "$5,700", "3-month average", "neutral"), Kpi("Nov dining", "$933", "planned $400", "bad"), Kpi("To savings", "$2,010", "35% of income", "good")])
plan = BudgetPlanner("January 2027", [Envelope("Housing", 1850), Envelope("Groceries", 380), Envelope("Dining", 400), Envelope("Transport", 280), Envelope("Shopping", 300), Envelope("Utilities", 190), Envelope("Subscriptions", 170), Envelope("Coffee", 70), Envelope("Entertainment", 50), Envelope("Savings", 2010)])
note = Insight("Trimming two categories frees $963", "Holding dining to $400 (Nov: $933) and shopping to $300 (Nov: $731) is what makes the $2,010 savings envelope possible.", "good")
next = NextSteps([Step("Track dining weekly", "Show my dining spending trend"), Step("Cut subscriptions too", "Which subscriptions should I cancel?")])`,
  },
  {
    match: /transaction|show|list|amazon|charges/i,
    program: `root = Screen("Dining charges", [kpis, list, next], "November · 22 charges")
kpis = Kpis([Kpi("Total", "$933", "November", "bad"), Kpi("Biggest", "Le Bistro Grill", "$334 over 4 visits", "neutral")])
list = Transactions("Dining", null, "2026-11", 25)
next = NextSteps([Step("Set a dining limit", "Plan a budget for January with a lower dining limit")])`,
  },
];

export const FALLBACK = `root = Screen("Here's your month so far", [map, info, next], "Demo mode — try one of the suggestions")
map = SpendingMap("2026-12")
info = Insight("Running in demo mode", "Add THESYS_API_KEY to .env to ask Vyra anything. Without a key, Vyra replays recorded screens for the suggested questions.", "info")
next = NextSteps([Step("Where did my money go?", "Where did my money go last month?"), Step("Can I afford an iPhone?", "Can I afford a new iPhone?"), Step("Audit subscriptions", "Which subscriptions should I cancel?")])`;

export function pickDemo(question: string): string {
  return DEMOS.find((d) => d.match.test(question))?.program ?? FALLBACK;
}
