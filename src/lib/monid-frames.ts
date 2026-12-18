/**
 * Side-channel frames the chat route writes into the response stream next to the
 * OpenUI Lang program: one line per frame, "\u001e" + JSON + "\n". The model never
 * sees or writes them; the client strips them before rendering.
 */

export const FRAME = "\u001e";

export type MonidRunFrame = {
  type: "monid_run";
  runId: string;
  provider: string;
  providerName?: string;
  endpoint: string;
  /** Worst-case cost from the listed price, in USD. null when Monid listed no price. */
  cost: number | null;
  priceLabel: string;
  status: string;
  /** Raw tool output, truncated. Used to check numbers the model copies onto the screen. */
  output: string;
  ms: number;
};

export type MonidWalletFrame = {
  type: "monid_wallet";
  before: number | null;
  after: number | null;
  currency: string;
};

export type MonidBlockedFrame = { type: "monid_blocked"; provider: string; endpoint: string; reason: string };

/** One thing the agent started doing, shown live while the screen is being built. */
export type StepFrame = {
  type: "step";
  /** "data" reads the user's own transactions; "monid" goes out to a paid tool. */
  kind: "data" | "monid";
  label: string;
  detail?: string;
  /** Milliseconds since the question was received. */
  at: number;
};

export type Frame = MonidRunFrame | MonidWalletFrame | MonidBlockedFrame | StepFrame;

export const encodeFrame = (f: Frame) => `${FRAME}${JSON.stringify(f)}\n`;

/** Splits a raw stream into the program text and complete frames. An unfinished trailing frame is held back. */
export function splitFrames(raw: string): { program: string; frames: Frame[] } {
  const frames: Frame[] = [];
  let program = "";
  let i = 0;
  for (;;) {
    const start = raw.indexOf(FRAME, i);
    if (start < 0) {
      program += raw.slice(i);
      break;
    }
    program += raw.slice(i, start);
    const end = raw.indexOf("\n", start);
    if (end < 0) break; // frame still arriving
    try {
      frames.push(JSON.parse(raw.slice(start + 1, end)) as Frame);
    } catch {
      /* ignore a malformed frame */
    }
    i = end + 1;
  }
  return { program, frames };
}
