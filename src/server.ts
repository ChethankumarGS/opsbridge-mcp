import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callTool } from "./callTool.js";
import { asToolError } from "./errors.js";
import { toolsForConfig } from "./tools/index.js";
import type { Clients } from "./clients.js";
import type { OpsBridgeConfig } from "./config.js";

export function buildServer(config: OpsBridgeConfig, clients: Clients): McpServer {
  const server = new McpServer({ name: "opsbridge-mcp", version: "0.1.0" });
  for (const def of toolsForConfig(config)) {
    server.registerTool(
      def.name,
      { description: def.description, inputSchema: def.inputSchema },
      async (args) => {
        try {
          const result = await callTool(def, args, { clients, config });
          return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
        } catch (e) {
          const te = asToolError(e);
          return {
            content: [{ type: "text" as const, text: JSON.stringify(te.toJSON(), null, 2) }],
            isError: true,
          };
        }
      },
    );
  }
  return server;
}
