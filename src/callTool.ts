import { z } from "zod";
import { asToolError, ToolError } from "./errors.js";
import type { ToolDef, ToolContext } from "./tools/index.js";

/**
 * Single entry point used by both the MCP server and the eval runner:
 * validates args against the tool schema, runs the handler, and normalizes
 * every failure into a recoverable ToolError with an actionable hint.
 */
export async function callTool(def: ToolDef, args: unknown, ctx: ToolContext): Promise<unknown> {
  const parsed = z.object(def.inputSchema).safeParse(args ?? {});
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ToolError(
      "INVALID_ARGS",
      `Invalid arguments for ${def.name}: ${first.path.join(".")} ${first.message}`,
      `Fix the arguments to match the ${def.name} schema and retry. ${first.path.join(".")}: ${first.message}`,
    );
  }
  try {
    return await def.handler(parsed.data, ctx);
  } catch (e) {
    throw asToolError(e);
  }
}
