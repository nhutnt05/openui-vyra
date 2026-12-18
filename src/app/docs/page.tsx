import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { packHandoff } from "@/lib/agent-bridge";
import { CopyField } from "./copy-field";
import "./docs.css";

export const metadata: Metadata = {
  title: "How to use Vyra",
  description: "What to ask Vyra, how to bring your own statement, live prices through Monid, and how to connect an AI assistant.",
};

/** A link that opens the app and asks `q` right away (the question rides in the #fragment). */
async function tryHref(q: string) {
  return `/#${await packHandoff(null, q)}`;
}

const SCREENS = [
  {
    id: "spending",
    name: "Spending map",
    what: "A treemap of the month, sized by what you spent. Tap a category to see its merchants, a six-month trend and a Why? button that explains the change.",
    asks: ["Where did my money go last month?", "Why did my dining spending go up?"],
    img: "/guide/spending.png",
  },
  {
    id: "afford",
    name: "Affordability check",
    what: "Pay now or in installments, set a down payment and APR, and watch a twelve-month balance projection with a verdict. With Monid on, it fetches today's prices from real stores first.",
    asks: ["Can I afford a new iPhone 18 Pro for $1,199 on 12 months at 0%?", "Can I afford a $2,400 trip to Japan in March?"],
    img: "/guide/afford.png",
  },
  {
    id: "subs",
    name: "Subscription audit",
    what: "Every recurring charge found in your transactions, grouped so overlaps stand out. Flip the switches and the yearly saving updates as you go.",
    asks: ["Which subscriptions should I cancel?", "How much do I spend on streaming?"],
    img: "/guide/subs.png",
  },
  {
    id: "split",
    name: "Bill splitter",
    what: "Tap faces on each line to say who had what, pick a tip, then copy payment requests. Attach a photo of the receipt with the camera button and Vyra reads the lines for you.",
    asks: ["Split last night's dinner with Minh and Lan, 18% tip"],
    img: "/guide/split.png",
  },
  {
    id: "budget",
    name: "Envelope budget",
    what: "A plan built from last month's actual spending, with a slider per envelope, a left-to-assign meter and a button to save the plan in this browser.",
    asks: ["Plan my January budget", "Help me save $500 a month"],
    img: "/guide/budget.png",
  },
];

const TOC = [
  ["start", "Get started"],
  ["screens", "What you can ask"],
  ["tapping", "Tap to go deeper"],
  ["data", "Use your own data"],
  ["monid", "Live data through Monid"],
  ["assistant", "Connect an AI"],
  ["privacy", "Your privacy"],
  ["faq", "Questions"],
] as const;

export default async function DocsPage() {
  const tries = new Map(await Promise.all(SCREENS.flatMap((s) => s.asks).map(async (q) => [q, await tryHref(q)] as const)));
  const heroTry = await tryHref("Where did my money go last month?");

  return (
    <div className="dg">
      <header className="dg-bar">
        <Link href="/" className="dg-brand">
          <span className="dg-logo">V</span>
          <span>
            <b>Vyra</b>
            <small>Guide</small>
          </span>
        </Link>
        <Link href="/" className="dg-open">Open Vyra</Link>
      </header>

      <section className="dg-hero">
        <div className="dg-hero-copy">
          <h1>Ask about your money. Get a screen you can use.</h1>
          <p>
            Vyra answers each question with the right interactive screen instead of a chat reply. This guide shows what to ask, how to bring your own
            statement, and how to let an AI assistant do it for you.
          </p>
          <div className="dg-hero-actions">
            <Link href="/" className="dg-btn primary">Open Vyra</Link>
            <a href="#assistant" className="dg-btn">Connect an AI</a>
          </div>
        </div>

        <a className="dg-cheque" href={heroTry} aria-label="Try it: Where did my money go last month?">
          <div className="dg-cheque-top">
            <span>Ask Vyra</span>
            <span>Answered in seconds</span>
          </div>
          <div className="dg-cheque-line">
            <small>Your question</small>
            <em>Where did my money go last month?</em>
          </div>
          <div className="dg-cheque-mid">
            <div className="dg-cheque-line grow">
              <small>Vyra&apos;s answer</small>
              <span>A spending map of November, the six places your dining money went, and a Why? button.</span>
            </div>
            <div className="dg-cheque-amount">
              <small>Spent in November</small>
              <b>$4,823</b>
            </div>
          </div>
          <div className="dg-cheque-foot">
            <span>Tap to try it on the sample account</span>
            <i>Vyra</i>
          </div>
        </a>
      </section>

      <div className="dg-body">
        <nav className="dg-toc" aria-label="On this page">
          {TOC.map(([id, label]) => (
            <a key={id} href={`#${id}`}>{label}</a>
          ))}
        </nav>

        <main className="dg-main">
          <section id="start" className="dg-sec">
            <h2>Get started</h2>
            <p className="dg-lead">No sign-up and no bank login. Vyra opens on a sample account so you can try everything before you bring your own data.</p>
            <ol className="dg-steps">
              <li>
                <b>Open Vyra.</b> The home screen shows the sample account: balance, this month&apos;s spending map and a few suggested questions.
              </li>
              <li>
                <b>Ask a question or tap a suggestion.</b> Type in the bar at the top, the way you&apos;d ask a friend who&apos;s good with money. A
                checklist shows what Vyra is doing while the screen is drawn.
              </li>
              <li>
                <b>Tap inside the screen.</b> Buttons, switches and sliders change the numbers right away, and buttons like Why? ask Vyra for the
                next screen.
              </li>
              <li>
                <b>Bring your own data</b> when you&apos;re ready: upload a CSV from your bank, or let an AI assistant send your transactions.
              </li>
            </ol>
            <figure className="dg-shot">
              <Image unoptimized src="/guide/home.png" alt="Vyra's home screen with the sample account" width={1440} height={1000} sizes="(max-width: 900px) 100vw, 860px" priority />
            </figure>
          </section>

          <section id="screens" className="dg-sec">
            <h2>What you can ask</h2>
            <p className="dg-lead">Five kinds of screens cover most money questions. Vyra picks the one that fits; you never choose a template.</p>
            {SCREENS.map((s) => (
              <article key={s.id} className="dg-screen">
                <div className="dg-screen-copy">
                  <h3>{s.name}</h3>
                  <p>{s.what}</p>
                  <div className="dg-tries">
                    {s.asks.map((q) => (
                      <a key={q} href={tries.get(q)} className="dg-try">
                        <small>Try it</small>
                        {q}
                      </a>
                    ))}
                  </div>
                </div>
                <figure className="dg-shot">
                  <Image unoptimized src={s.img} alt={`${s.name} screen`} width={1440} height={1000} sizes="(max-width: 900px) 100vw, 560px" />
                </figure>
              </article>
            ))}
          </section>

          <section id="tapping" className="dg-sec">
            <h2>Tap to go deeper</h2>
            <p className="dg-lead">Every screen is a starting point. You tap and click; you only type when you want to.</p>
            <dl className="dg-defs">
              <div>
                <dt>Why? and Cut back</dt>
                <dd>On the spending map, these ask Vyra to explain a change or suggest where to trim, and the answer is a new screen.</dd>
              </div>
              <div>
                <dt>Switches and sliders</dt>
                <dd>Keep or cancel a subscription, change a down payment, move a budget envelope. The totals update instantly, with no new question.</dd>
              </div>
              <div>
                <dt>Use, on a store price</dt>
                <dd>Pick which store&apos;s price the affordability check should use.</dd>
              </div>
              <div>
                <dt>Follow-up questions</dt>
                <dd>The chips at the bottom of each screen are the natural next questions. Tap one to ask it.</dd>
              </div>
              <div>
                <dt>Screens</dt>
                <dd>Everything you&apos;ve asked is listed in the sidebar. Tap a title to go back to that screen.</dd>
              </div>
              <div>
                <dt>Receipt photo</dt>
                <dd>The camera button in the ask bar attaches a photo of a bill, which is the fastest way to split it.</dd>
              </div>
            </dl>
          </section>

          <section id="data" className="dg-sec">
            <h2>Use your own data</h2>
            <p className="dg-lead">There are two ways in. Both keep your statement in this browser.</p>
            <div className="dg-two">
              <div className="dg-card">
                <h3>Upload a CSV</h3>
                <p>
                  Export transactions from your bank, click <b>Upload CSV</b> in the sidebar and pick the file. Vyra finds the columns on its own.
                </p>
                <table className="dg-csv">
                  <thead>
                    <tr><th>date</th><th>description</th><th>amount</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>2026-11-02</td><td>Rent November</td><td>-1600.00</td></tr>
                    <tr><td>2026-11-03</td><td>SQ *BLUESTONE LANE</td><td>-6.45</td></tr>
                    <tr><td>2026-11-15</td><td>ACME PAYROLL</td><td>4200.00</td></tr>
                  </tbody>
                </table>
                <ul className="dg-list">
                  <li>Debit and credit columns work instead of one amount column, and a balance column is used when present.</li>
                  <li>Comma, semicolon and tab separators; US, EU and Vietnamese number formats; amounts in đ or VND are read as VND.</li>
                  <li>Merchants Vyra can&apos;t place go to Other. If Monid is on, a sidebar button looks them up.</li>
                </ul>
                <a className="dg-inline" href="/sample-statement.csv" download>Download the sample CSV</a>
              </div>
              <div className="dg-card">
                <h3>Let an AI assistant send it</h3>
                <p>
                  No CSV at hand? Give your assistant a PDF statement, pasted rows, receipts or emails. It turns them into transactions and opens Vyra
                  with them loaded. See <a href="#assistant">Connect an AI</a>.
                </p>
                <h3 className="dg-mt">Back to the sample</h3>
                <p>
                  <b>Use sample</b> in the sidebar removes your statement from this browser and brings the sample account back.
                </p>
              </div>
            </div>
          </section>

          <section id="monid" className="dg-sec">
            <h2>Live data through Monid</h2>
            <p className="dg-lead">
              Your statement can&apos;t tell Vyra what a phone costs today or where a cancel button is. For those answers Vyra&apos;s agent finds a
              paid tool through Monid, runs it, and shows you exactly what it used and what it cost.
            </p>
            <div className="dg-uses">
              <div>
                <h3>Today&apos;s prices</h3>
                <p>Ask whether you can afford something and Vyra compares store prices first. Each price is checked against what the tool returned.</p>
              </div>
              <div>
                <h3>How to cancel, and a cheaper plan</h3>
                <p>From the subscription audit, Help me cancel finds each service&apos;s own help page, the price it lists today, and a cheaper plan if one exists.</p>
              </div>
              <div>
                <h3>Cryptic merchants</h3>
                <p>Lines like SQ *BLUESTONE LANE NY are looked up and filed under the right category, with the source. Change any of them before it&apos;s applied.</p>
              </div>
            </div>
            <figure className="dg-shot wide">
              <Image unoptimized src="/guide/cancel.png" alt="The step checklist and the cancel plan built from Monid search results" width={1424} height={1000} sizes="(max-width: 900px) 100vw, 860px" />
              <figcaption>While Vyra works you see each step. When it&apos;s done, the steps fold into one line you can open again.</figcaption>
            </figure>
            <div className="dg-two">
              <div>
                <h3>The receipt</h3>
                <p>
                  Every answer that used Monid ends with a receipt: each tool that ran, its price, the raw output if you want to check it, the total
                  charged and the wallet balance. Tools that were held back are listed too, with the reason.
                </p>
              </div>
              <div>
                <h3>Spending limits</h3>
                <p>
                  A question can spend at most $0.05 and run at most three paid tools. A tool whose cost can&apos;t be capped is never run, and a run
                  that fails isn&apos;t charged.
                </p>
              </div>
            </div>
            <figure className="dg-shot wide">
              <Image unoptimized src="/guide/merchants.png" alt="Unknown merchants sorted into categories with Monid web search" width={1424} height={1000} sizes="(max-width: 900px) 100vw, 860px" />
            </figure>
          </section>

          <section id="assistant" className="dg-sec">
            <h2>Connect an AI assistant</h2>
            <p className="dg-lead">
              Vyra is also an MCP server, so Claude, ChatGPT, Cursor and other assistants can use it. Your assistant reads the statement; Vyra turns it
              into screens.
            </p>
            <h3>Server URL</h3>
            <CopyField path="/api/mcp" />
            <div className="dg-clients">
              <div>
                <h3>Claude, on the web or desktop</h3>
                <p>Settings → Connectors → Add custom connector, then paste the server URL.</p>
              </div>
              <div>
                <h3>ChatGPT</h3>
                <p>With developer mode on, add a connector and paste the server URL.</p>
              </div>
              <div>
                <h3>Claude Code</h3>
                <CopyField value="claude mcp add --transport http vyra {origin}/api/mcp" />
              </div>
              <div>
                <h3>Cursor, VS Code and other clients</h3>
                <CopyField multiline value={`{\n  "mcpServers": {\n    "vyra": { "url": "{origin}/api/mcp" }\n  }\n}`} />
              </div>
            </div>
            <div className="dg-flow">
              <h3>Then ask your assistant</h3>
              <blockquote>Here&apos;s my bank statement. Use Vyra to show me where my money went last month.</blockquote>
              <ol className="dg-steps compact">
                <li>The assistant reads your statement and calls <code>analyze_finances</code> to get the numbers.</li>
                <li>It calls <code>open_in_vyra</code> with your transactions and your question.</li>
                <li>You get an Open in Vyra link. Click it and the screen opens with your data loaded.</li>
              </ol>
            </div>
            <div className="dg-two">
              <div>
                <h3>Agents inside your browser</h3>
                <p>
                  If your browser supports WebMCP, an early web standard available in Chrome&apos;s preview or through the MCP-B extension, agents can
                  use the open Vyra page directly: read your summary, add transactions, ask Vyra and switch screens.
                </p>
              </div>
              <figure className="dg-shot narrow">
                <Image unoptimized src="/guide/connect.png" alt="The Connect an AI dialog in Vyra" width={620} height={952} sizes="320px" />
              </figure>
            </div>
          </section>

          <section id="privacy" className="dg-sec">
            <h2>Your privacy</h2>
            <ul className="dg-privacy">
              <li>
                <b>Your statement stays in this browser.</b> It&apos;s saved in local storage on this device, not in an account.
              </li>
              <li>
                <b>Each question sends a summary and your transactions</b> to Vyra&apos;s server, which passes them to the model through OpenUI Gateway
                to draw the screen. Nothing is stored on the server.
              </li>
              <li>
                <b>Monid tools only receive the search text</b> they need, such as a product name, a service name or a merchant name, never your
                statement.
              </li>
              <li>
                <b>Open in Vyra links carry your data after the # sign.</b> Browsers don&apos;t send that part to any server. Vyra asks before it
                replaces a statement you already saved.
              </li>
              <li>
                <b>Remove your data any time</b> with Use sample in the sidebar, or by clearing this site&apos;s data in your browser.
              </li>
            </ul>
          </section>

          <section id="faq" className="dg-sec">
            <h2>Questions</h2>
            <div className="dg-faq">
              <details>
                <summary>Does Vyra connect to my bank?</summary>
                <p>No. It only reads what you give it: the sample account, a CSV you upload, or transactions your AI assistant sends. It can&apos;t move money.</p>
              </details>
              <details>
                <summary>What does &ldquo;Couldn&apos;t build this screen&rdquo; mean?</summary>
                <p>
                  The model behind Vyra didn&apos;t answer. The message under it says why, for example when the free model&apos;s daily requests have
                  run out and when they reset. Try again later, or tap Try again.
                </p>
              </details>
              <details>
                <summary>What is demo mode?</summary>
                <p>When the app runs without a model key, it replays recorded screens for the suggested questions so you can still click through everything.</p>
              </details>
              <details>
                <summary>Who pays for Monid tools?</summary>
                <p>The app&apos;s own Monid wallet, within the limits above. You don&apos;t need a Monid account.</p>
              </details>
              <details>
                <summary>Does it work on my phone?</summary>
                <div className="dg-faq-phone">
                  <p>Yes. The sidebar folds into the menu button, and every screen is built for touch.</p>
                  <Image unoptimized src="/guide/mobile.png" alt="Vyra on a phone" width={390} height={844} sizes="180px" />
                </div>
              </details>
              <details>
                <summary>Which currencies work?</summary>
                <p>Amounts are shown in your statement&apos;s currency. Files with amounts in đ or VND are read as Vietnamese dong automatically; an AI assistant can pass any ISO currency code.</p>
              </details>
            </div>
          </section>

          <footer className="dg-foot">
            <p>Vyra is built with OpenUI for Burn The Chat.</p>
            <Link href="/" className="dg-btn primary">Open Vyra</Link>
          </footer>
        </main>
      </div>
    </div>
  );
}
