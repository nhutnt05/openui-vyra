# Vyra — money, answered with screens

**Burn The Chat · OpenUI Buildathon · Application track**

Vyra is a personal finance app with no chat bubbles. You ask a money question, and the answer arrives as the right screen for it, streamed with [OpenUI](https://www.openui.com):

| You ask | You get |
| --- | --- |
| "Where did my money go last month?" | A tappable **treemap** of the month. Tap a category to see its merchants, a 6-month trend and a "Why?" button. |
| "Can I afford an iPhone on 12 months?" | An **affordability simulator** with pay-now / installment terms, down-payment and APR sliders, a 12-month balance projection and a live verdict. |
| "Which subscriptions should I cancel?" | Every **recurring charge** detected from your transactions, grouped with overlaps flagged and keep/cancel switches. A live "save $X/yr" total updates as you toggle. |
| "Split this bill" (text or 📷 receipt photo) | A **bill splitter**. Tap faces on each line to say who had what, change the tip, then copy payment requests. |
| "Plan my January budget" | An **envelope budget** built from last month's actuals, with sliders, a "left to assign" meter and a save button. |

Every screen ends with follow-up chips, and every button inside a screen (Why?, Cut back, Help me cancel 3, Save up for it instead…) asks Vyra for the next screen. You tap and click; you only type when you want to.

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

## Run it

```bash
npm install
cp .env.example .env      # then add your key, or run: npx @openuidev/cli@latest generate-api-key
npm run dev               # http://localhost:3000
```

- **No key?** Vyra runs in **demo mode** and replays recorded screens for the suggested questions, so anyone can click through it.
- **Model:** set `VYRA_MODEL` to any id from the [Gateway models list](https://www.openui.com/cloud/gateway/models).
- **Your own data:** click **Upload CSV** and pick a bank export with date, description and amount columns (or debit/credit columns). Comma, semicolon and tab separators work, and so do US/EU/VN number formats. `public/sample-statement.csv` is an example. The statement is kept in your browser's localStorage. Each question sends a compact summary and the transactions to the app's own API route so the model and its search tool can use them; nothing is stored on the server.

## Project map

```
src/lib/finance/        sample account, analytics (monthly summaries, subscription detection), CSV import
src/lib/vi-library/     OpenUI component library + charts (treemap, bars, line)
src/lib/prompt-options.ts   preamble, rules and examples sent through Gateway
src/lib/demo-responses.ts   recorded screens for demo mode
src/app/api/chat/route.ts   Gateway streaming + tool loop
src/components/vyra-app.tsx app shell: ask bar, receipt photo, screen history
```

Built for [Burn The Chat](https://www.burnthechat.com) by nhutnt05 · #BurnTheChat
