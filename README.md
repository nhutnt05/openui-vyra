# Vyra — money, answered with screens

**Burn The Chat · OpenUI Buildathon · Application track**

[![Watch the 1-minute Vyra demo, with voiceover](docs/demo-poster.png)](https://youtu.be/yPEpHSSsdNQ)

**[Watch the 1-minute demo on YouTube](https://youtu.be/yPEpHSSsdNQ)** (1:08, with voiceover; also as an [MP4 in this repo](docs/vyra-demo.mp4)). It's recorded on the live app at [vyra-nine-xi.vercel.app](https://vyra-nine-xi.vercel.app): a spending map built from one question, tapping into a category, a subscription audit with live savings, and an affordability check with live store prices and a receipt from Monid. AI waits are sped up and marked "Sped up" on screen.

Vyra is a personal finance app with no chat bubbles. You ask a money question, and the answer arrives as the right screen for it, streamed with [OpenUI](https://www.openui.com):

| You ask | You get |
| --- | --- |
| "Where did my money go last month?" | A tappable **treemap** of the month. Tap a category to see its merchants, a 6-month trend and a "Why?" button. |
| "Can I afford an iPhone on 12 months?" | An **affordability simulator** with pay-now / installment terms, down-payment and APR sliders, a 12-month balance projection and a live verdict. |
| "Which subscriptions should I cancel?" | Every **recurring charge** detected from your transactions, grouped with overlaps flagged and keep/cancel switches. A live "save $X/yr" total updates as you toggle. |
| "Split this bill" (text or 📷 receipt photo) | A **bill splitter**. Tap faces on each line to say who had what, change the tip, then copy payment requests. |
| "Plan my January budget" | An **envelope budget** built from last month's actuals, with sliders, a "left to assign" meter and a save button. |

New here? The in-app guide at [`/docs`](https://vyra-nine-xi.vercel.app/docs) shows what to ask, how to bring your own data and how to connect an AI assistant.

Every screen ends with follow-up chips, and every button inside a screen (Why?, Cut back, Help me cancel 3, Save up for it instead…) asks Vyra for the next screen. You tap and click; you only type when you want to.

When an answer needs facts your statement doesn't have, such as today's price of a phone, how to cancel a service, or what `SQ *BLUESTONE LANE NY` is, Vyra's agent finds and pays for a tool through **Monid** and shows you the receipt. See [Live data through Monid](#live-data-through-monid).

![Home](docs/home.png)

| | |
| --- | --- |
| ![Spending](docs/spending.png) | ![Afford](docs/afford.png) |
| ![Subscriptions](docs/subs.png) | ![Split](docs/split.png) |
| ![Budget](docs/budget.png) | ![Mobile](docs/mobile.png) |

## How OpenUI does the work

- **A focused component library** (`src/lib/vi-library`) with a root `Screen` and finance blocks: `SpendingMap`, `Trend`, `Transactions`, `AffordabilityCheck`, `SubscriptionAudit`, `BillSplit`, `BudgetPlanner`, `Kpis`, `Insight` and `NextSteps`. `npx @openuidev/cli generate` turns it into the spec and system prompt.
- **The model picks and configures the screen.** It writes OpenUI Lang that the `Renderer` draws while it streams, so the screen shell appears first and fills in.
- **Data-bound components keep numbers honest.** `SpendingMap`, `Trend`, `Transactions`, `AffordabilityCheck` and `SubscriptionAudit` read the user's real transactions in the browser. The model passes only parameters, such as `AffordabilityCheck("iPhone 18 Pro", 1199, 12)`, so it can't invent amounts. That also keeps responses short and fast.
- **Interaction feeds back into the model.** Components call `useTriggerAction()`, and the app sends the result as the next question. The model also has a server-side `search_transactions` tool for specific lookups.
- **OpenUI Gateway** (`https://api.thesys.dev/v1`) serves the model, using a free Gemini model by default, and validates OpenUI Lang while it streams.

## Live data through Monid

Your bank statement can't tell Vyra what a phone costs today or where a cancel button is. For those answers the agent uses [Monid](https://monid.ai): it finds a tool, checks the tool's price and inputs, pays for one run and builds the screen from what the run returned.

| Where | What the agent does | What you get |
| --- | --- | --- |
| "Can I afford a new iPhone?" | Finds a shopping tool and runs it for the product | **`PriceCompare`**: store prices, each checked against the run output. Tap **Use** on a store and the affordability check below switches to that price. |
| "Help me cancel 3" (from the subscription audit) | Runs a web search for each service's help page | **`CancelPlan`**: cancellation steps with their source link, the price the service lists today, and a cheaper plan with **Downgrade instead** when there is one. A ⚠ appears if your charge is higher than the listed price. |
| **Sort N unknown merchants · Monid** (sidebar button, shown when your statement has merchants Vyra can't place) | Looks up each cryptic card-statement merchant in parallel, then one Gateway call files them into your categories | **`MerchantReview`**: suggested category, what the business is and where that came from. Change any row before it's applied. |

**You see what the agent did and what it cost.**

- While Vyra works, a checklist shows each step: *Finding a tool on Monid* (with the search it used), *Checking* the tool (price and inputs), then *Running* it, with its price, such as $0.003 per call.
- When the answer arrives, the checklist folds into one line, such as *Answered in 11.5s with 3 tool calls, 1 paid through Monid*.
- Every answer that used Monid ends with a **`ToolReceipt`**. It lists each paid run with its price and raw output, the total charged and the wallet balance before and after.

**How it's wired**

- `src/lib/monid.ts` is a server-only client for Monid's `/v1/discover`, `/v1/inspect` and `/v1/run`, plus the wallet balance. It polls runs that are still processing.
- The chat route gives the model three tools: `monid_discover`, `monid_inspect` and `monid_run`. Each result also goes to the browser as a side-channel frame next to the OpenUI Lang stream (`src/lib/monid-frames.ts`). The receipt is therefore built from what Monid returned, not from what the model wrote.
- Prices, numbers and links the model puts on screen are matched against the raw run output. Each one is marked *✓ matches Monid data* or *⚠ not found in Monid data*.
- Merchant sorting has its own route, `src/app/api/categorize/route.ts`, because it starts from a button, not a question.

**Spending guards.** These are enforced on the server before any paid call. When a guard stops a run, the checklist shows *Skipped* with the reason.

| Guard | Default | Set with |
| --- | --- | --- |
| Only tools that `monid_discover` returned in the same question can be run | always on | n/a |
| Tools whose worst-case cost can't be bounded are refused: no listed price, or billed per credit | always on | n/a |
| Budget per question, checked against each tool's worst-case price | $0.05 | `MONID_MAX_USD_PER_QUESTION` |
| Paid runs per question | 3 | `MONID_MAX_RUNS_PER_QUESTION` |
| Only these providers may be run | any | `MONID_ALLOWED_PROVIDERS` (comma list) |
| Merchant sorting: merchants per tap and budget per tap | 12, $0.05 | `MONID_MAX_CATEGORIZE`, `MONID_MAX_USD_PER_CATEGORIZE` |

If `MONID_API_KEY` isn't set, these features step aside:

- The model is told Monid is unavailable and uses the price you gave.
- The sort button is hidden.
- Cancellation help shows general steps without prices or links.

## Use Vyra from your AI assistant

You don't need a CSV. An assistant such as Claude, ChatGPT or Cursor can read a statement for you, whether it's a PDF, pasted rows, receipts or emails. It hands the transactions to Vyra, and Vyra opens the screen you asked for. Click **Connect an AI** in the sidebar for the URL and setup steps.

**MCP server.** Vyra's MCP server is at `https://<your-host>/api/mcp`. It speaks Streamable HTTP, is stateless and needs no key.

| Tool | What it does |
| --- | --- |
| `analyze_finances` | Returns balance, monthly income and spending, spending by category, top merchants and subscriptions, and can search transactions. With no data it uses the sample account, clearly marked. |
| `open_in_vyra` | Returns a link that opens Vyra with the transactions loaded. If you give it a question, such as *Where did my money go last month?*, Vyra draws that screen when the link opens. |

```bash
claude mcp add --transport http vyra https://<your-host>/api/mcp     # Claude Code
```

In Claude (web or desktop), go to Settings → Connectors → Add custom connector and paste the URL. Cursor, VS Code and other clients use `{"mcpServers":{"vyra":{"url":"https://<your-host>/api/mcp"}}}`.

**Your data stays with you.**

- The tools only compute on what the assistant sends in that call. They store nothing and call no paid service, so the endpoint can be public.
- The link carries the data in its `#fragment`, deflate-compressed. Browsers never send the fragment to a server.
- When the link opens, Vyra checks the data again, asks before it replaces a statement already saved in the browser, and removes the fragment from the address bar.

**Agents inside the browser (WebMCP).** Some agents run inside the browser, using WebMCP through Chrome's early preview or the MCP-B extension. Vyra registers these tools on the page:

- `get_finance_summary` and `search_transactions` read the open account.
- `add_transactions` adds transactions and skips exact duplicates.
- `ask_vyra` draws a screen and returns its text.
- `list_screens` and `open_screen` move between screens.

The code is in `src/app/api/mcp/route.ts`, `src/lib/agent-bridge.ts` and `src/lib/webmcp.ts`.

## Run it

```bash
npm install
cp .env.example .env      # then add your key, or run: npx @openuidev/cli@latest generate-api-key
npm run dev               # http://localhost:3000
```

- **No key?** Vyra runs in **demo mode** and replays recorded screens for the suggested questions, so anyone can click through it.
- **Model:** set `VYRA_MODEL` to any id from the [Gateway models list](https://www.openui.com/cloud/gateway/models).
- **Live data (optional):** create a key at [Monid API keys](https://app.monid.ai/access/api-keys) and save it as `MONID_API_KEY` in `.env`. The guards above keep each question under $0.05 by default. To pin the search tool used for cancellation help and merchant sorting, set `MONID_SEARCH_PROVIDER` and `MONID_SEARCH_ENDPOINT`.
- **Your own data:** click **Upload CSV** and pick a bank export with date, description and amount columns (or debit/credit columns). Comma, semicolon and tab separators work, and so do US/EU/VN number formats. `public/sample-statement.csv` is an example. The statement is kept in your browser's localStorage. Each question sends a compact summary and the transactions to the app's own API route so the model and its search tool can use them; nothing is stored on the server.

## Project map

```
src/lib/finance/        sample account, analytics (monthly summaries, subscription detection), CSV import
src/lib/vi-library/     OpenUI component library + charts (treemap, bars, line)
src/lib/prompt-options.ts   preamble, rules and examples sent through Gateway
src/lib/demo-responses.ts   recorded screens for demo mode
src/app/api/chat/route.ts   Gateway streaming + tool loop (transaction search, Monid tools, spending guards)
src/app/api/categorize/route.ts   unknown-merchant lookup through Monid
src/app/api/mcp/route.ts    MCP server for AI assistants (analyze_finances, open_in_vyra)
src/lib/agent-bridge.ts     validates agent-sent transactions; packs "Open in Vyra" links
src/lib/webmcp.ts           registers page tools for in-browser agents
src/lib/monid.ts            server-only Monid client
src/lib/monid-frames.ts     side-channel frames (tool runs, steps, wallet) next to the OpenUI Lang stream
src/components/vyra-app.tsx app shell: ask bar, receipt photo, screen history
```

Built for [Burn The Chat](https://www.burnthechat.com) by nhutnt05 · #BurnTheChat
