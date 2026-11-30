import { z } from "zod";
import type { ToolDef } from "./index.js";

const pageId = z
  .string()
  .regex(/^[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}$/, "expected a Notion page UUID");

export const notionTools: ToolDef[] = [
  {
    name: "notion_search",
    scope: "notionDocs",
    description:
      "Search Notion pages shared with the integration, by title or content. Read-only. Returns page id, title, URL and last-edited time.",
    inputSchema: {
      query: z.string().min(1).describe("Search text, e.g. 'runbook'"),
      limit: z.number().int().min(1).max(25).default(10).describe("Max pages to return (1-25)"),
    },
    handler: async (args, ctx) => {
      const pages = await ctx.clients.notion.search(args.query, args.limit);
      return { pages, count: pages.length };
    },
  },
  {
    name: "notion_get_page",
    scope: "notionDocs",
    description: "Read one Notion page as markdown, by page UUID. Read-only.",
    inputSchema: {
      page_id: pageId.describe("Notion page UUID, dashes optional"),
    },
    handler: async (args, ctx) => {
      const id = args.page_id.toLowerCase();
      const dashed = id.includes("-")
        ? id
        : `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
      const { page, markdown } = await ctx.clients.notion.getPageMarkdown(dashed);
      return { page, markdown };
    },
  },
];
