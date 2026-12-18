/**
 * WebMCP: lets an AI agent running in the user's browser call tools this page offers,
 * through navigator.modelContext (an early web standard: Chrome's preview, or the
 * MCP-B extension's polyfill). The draft API has changed shape, so both
 * registerTool() and provideContext() are supported; without it nothing happens.
 */

export type WebMcpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean };
  execute: (input: Record<string, unknown>) => Promise<unknown>;
};

type Registration = { unregister?: () => void } | void;
type ModelContext = {
  registerTool?: (tool: unknown) => Registration;
  unregisterTool?: (name: string) => void;
  provideContext?: (ctx: { tools: unknown[] }) => void;
  clearContext?: () => void;
};

const modelContext = () => (typeof navigator === "undefined" ? undefined : (navigator as Navigator & { modelContext?: ModelContext }).modelContext);

export const webMcpAvailable = () => !!modelContext();

/** Registers the tools; returns a function that removes them. */
export function registerWebMcp(tools: WebMcpTool[]): () => void {
  const mc = modelContext();
  if (!mc) return () => {};
  const wrap = (t: WebMcpTool) => ({
    ...t,
    execute: async (input: Record<string, unknown> | undefined) => {
      try {
        const r = await t.execute(input ?? {});
        return { content: [{ type: "text", text: typeof r === "string" ? r : JSON.stringify(r) }] };
      } catch (e) {
        return { content: [{ type: "text", text: `Error: ${(e as Error).message}` }], isError: true };
      }
    },
  });

  if (typeof mc.registerTool === "function") {
    const regs = tools.map((t) => {
      try {
        return mc.registerTool!(wrap(t));
      } catch {
        return undefined; // e.g. already registered by a previous mount
      }
    });
    return () =>
      regs.forEach((r, i) => {
        try {
          if (r && typeof r.unregister === "function") r.unregister();
          else mc.unregisterTool?.(tools[i].name);
        } catch {
          /* already gone */
        }
      });
  }
  if (typeof mc.provideContext === "function") {
    mc.provideContext({ tools: tools.map(wrap) });
    return () => {
      try {
        if (mc.clearContext) mc.clearContext();
        else mc.provideContext!({ tools: [] });
      } catch {
        /* page is going away */
      }
    };
  }
  return () => {};
}
