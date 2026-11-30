import type { ZodRawShape } from "zod";
import type { Clients } from "../clients.js";
import type { OpsBridgeConfig } from "../config.js";
import { githubTools } from "./githubIssues.js";
import { notionTools } from "./notionDocs.js";
import { mongoTools } from "./mongoQuery.js";

export interface ToolContext {
  clients: Clients;
  config: OpsBridgeConfig;
}

export interface ToolDef {
  name: string;
  description: string;
  scope: keyof OpsBridgeConfig["tools"];
  inputSchema: ZodRawShape;
  handler: (args: any, ctx: ToolContext) => Promise<unknown>;
}

export function allTools(): ToolDef[] {
  return [...githubTools, ...notionTools, ...mongoTools];
}

/** Tools actually exposed, after scoped permissions are applied. */
export function toolsForConfig(config: OpsBridgeConfig): ToolDef[] {
  return allTools().filter((t) => config.tools[t.scope]);
}
