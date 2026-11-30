import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildServer } from "./server.js";
import { loadConfig } from "./config.js";
import { realGitHubClient, realMongoClient, realNotionClient, type Clients } from "./clients.js";

/** Create each upstream client on first use, so the server starts cleanly
 *  even before credentials are set; the first call then fails with a
 *  recoverable MISSING_CREDENTIALS error and an actionable hint. */
function lazy<T extends object>(factory: () => T): T {
  let inst: T | undefined;
  return new Proxy({} as T, {
    get(_, prop) {
      inst ??= factory();
      return (inst as any)[prop];
    },
  });
}

const config = loadConfig();
const clients: Clients = {
  github: lazy(realGitHubClient),
  notion: lazy(realNotionClient),
  mongo: lazy(realMongoClient),
};

const server = buildServer(config, clients);
await server.connect(new StdioServerTransport());
console.error("opsbridge-mcp listening on stdio");
