"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const noop = () => () => {};

/** How to plug an AI assistant into Vyra: the MCP server URL, setup per client, and WebMCP status. */
export function ConnectAI({ open, onClose, webMcpTools }: { open: boolean; onClose: () => void; webMcpTools: string[] | null }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // The URL depends on where the app is served; empty during server rendering.
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => "",
  );
  const url = `${origin}/api/mcp`;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
    } catch {
      setCopied(null);
    }
  };

  const snippets: { key: string; client: string; how: string; code?: string }[] = [
    { key: "claude", client: "Claude (web and desktop)", how: "Settings → Connectors → Add custom connector, then paste the server URL." },
    { key: "code", client: "Claude Code", how: "Run in a terminal:", code: `claude mcp add --transport http vyra ${url}` },
    {
      key: "json",
      client: "Cursor, VS Code and other MCP clients",
      how: "Add to the client's MCP settings:",
      code: JSON.stringify({ mcpServers: { vyra: { url } } }, null, 2),
    },
    { key: "chatgpt", client: "ChatGPT", how: "With developer mode on, add a connector and paste the server URL." },
  ];

  return (
    <dialog ref={ref} className="vy-connect" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="vy-connect-title">
      <div className="vy-connect-body">
        <header>
          <h2 id="vy-connect-title">Connect an AI assistant</h2>
          <button type="button" className="vy-connect-x" onClick={onClose} aria-label="Close">×</button>
        </header>
        <p>
          Let your assistant read a statement, receipts or emails, analyze them with Vyra and open the right screen for you. No CSV needed. Vyra&apos;s
          server keeps nothing: your data rides in the link the assistant gives you and stays in this browser.
        </p>

        <section>
          <h3>Server URL</h3>
          <div className="vy-connect-url">
            <code>{url}</code>
            <button type="button" onClick={() => void copy("url", url)}>{copied === "url" ? "Copied" : "Copy"}</button>
          </div>
        </section>

        <section>
          <h3>Add it to your assistant</h3>
          <ul className="vy-connect-clients">
            {snippets.map((s) => (
              <li key={s.key}>
                <b>{s.client}</b>
                <span>{s.how}</span>
                {s.code && (
                  <div className="vy-connect-code">
                    <pre>{s.code}</pre>
                    <button type="button" onClick={() => void copy(s.key, s.code!)}>{copied === s.key ? "Copied" : "Copy"}</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3>Then ask it, for example</h3>
          <blockquote>Here&apos;s my bank statement. Use Vyra to show me where my money went last month.</blockquote>
          <p className="vy-connect-small">
            The assistant calls <code>analyze_finances</code> to read your spending and <code>open_in_vyra</code> to hand you a link that opens this
            app with your data and the screen you asked for. <a href="/docs#assistant">Read the full guide</a>
          </p>
        </section>

        <section>
          <h3>Agents in this browser</h3>
          {webMcpTools ? (
            <p className="vy-connect-small">
              <span className="vy-connect-on">WebMCP on.</span> Agents running in this browser can use this page directly: {webMcpTools.join(", ")}.
            </p>
          ) : (
            <p className="vy-connect-small">
              This browser doesn&apos;t offer WebMCP yet. It&apos;s an early web standard for agents inside the browser, available in Chrome&apos;s preview
              or with the MCP-B extension. When it&apos;s on, agents can add transactions and ask Vyra on this page.
            </p>
          )}
        </section>
      </div>
    </dialog>
  );
}
