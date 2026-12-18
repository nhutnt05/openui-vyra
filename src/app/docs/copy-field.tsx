"use client";

import { useState, useSyncExternalStore } from "react";

const noop = () => () => {};

/** A value with a Copy button. `path` is appended to this site's origin (read in the browser). */
export function CopyField({ value, path, multiline }: { value?: string; path?: string; multiline?: boolean }) {
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => "https://vyra-nine-xi.vercel.app",
  );
  const text = (value ?? "").replaceAll("{origin}", origin) + (path ? `${origin}${path}` : "");
  const [copied, setCopied] = useState(false);
  return (
    <div className={`dg-copy ${multiline ? "multi" : ""}`}>
      {multiline ? <pre>{text}</pre> : <code>{text}</code>}
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
