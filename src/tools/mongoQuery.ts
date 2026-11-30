import { z } from "zod";
import { ToolError } from "../errors.js";
import type { ToolDef } from "./index.js";

function findDeniedOperator(value: unknown, denied: string[], path = "$"): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findDeniedOperator(value[i], denied, `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (denied.includes(k)) return `${path}.${k}`;
      const hit = findDeniedOperator(v, denied, `${path}.${k}`);
      if (hit) return hit;
    }
  }
  return null;
}

export const mongoTools: ToolDef[] = [
  {
    name: "mongo_find",
    scope: "mongoQuery",
    description:
      "Run a read-only find against an allowlisted MongoDB collection. Code execution operators ($where, $function, $accumulator) are rejected, and the result limit is capped by server config.",
    inputSchema: {
      collection: z.string().min(1).describe("Collection name; must be on the server allowlist"),
      filter: z.record(z.unknown()).default({}).describe("MongoDB filter document"),
      limit: z.number().int().min(1).max(500).default(20).describe("Max documents to return; capped by server config"),
    },
    handler: async (args, ctx) => {
      const { allowedCollections, maxLimit, deniedOperators } = ctx.config.mongo;
      if (!allowedCollections.includes(args.collection)) {
        throw new ToolError(
          "PERMISSION_DENIED",
          `Collection '${args.collection}' is not on the read allowlist.`,
          allowedCollections.length
            ? `Use one of the allowlisted collections: ${allowedCollections.join(", ")}.`
            : "No collections are allowlisted. Add this collection to mongo.allowedCollections in opsbridge.config.json, then retry.",
        );
      }
      const deniedPath = findDeniedOperator(args.filter, deniedOperators);
      if (deniedPath) {
        throw new ToolError(
          "UNSAFE_FILTER",
          `Filter uses a denied operator at ${deniedPath}.`,
          `Remove the operator at ${deniedPath}. Denied: ${deniedOperators.join(", ")}. Rewrite with safe operators such as $eq, $ne, $in, $gt, $lt.`,
        );
      }
      const limitApplied = Math.min(args.limit, maxLimit);
      const documents = await ctx.clients.mongo.find(args.collection, args.filter, limitApplied);
      return { documents, count: documents.length, limitApplied };
    },
  },
];
