import { z } from "zod";
import type { ToolDef } from "./index.js";

export const githubTools: ToolDef[] = [
  {
    name: "github_list_issues",
    scope: "githubIssues",
    description:
      "List issues in the configured GitHub repository. Read-only. Filter by state and labels. Returns number, title, state, labels and URL for each issue.",
    inputSchema: {
      state: z.enum(["open", "closed", "all"]).optional().describe("Issue state filter, default 'open'"),
      labels: z.array(z.string()).max(5).optional().describe("Label names to filter by (AND), max 5"),
      limit: z.number().int().min(1).max(100).default(30).describe("Max issues to return (1-100)"),
    },
    handler: async (args, ctx) => {
      const issues = await ctx.clients.github.listIssues({
        state: args.state ?? "open",
        labels: args.labels ?? [],
        limit: args.limit,
      });
      return { issues, count: issues.length };
    },
  },
  {
    name: "github_get_issue",
    scope: "githubIssues",
    description: "Get one GitHub issue by number, including its body. Read-only.",
    inputSchema: {
      number: z.number().int().positive().describe("Issue number, e.g. 101"),
    },
    handler: async (args, ctx) => {
      const issue = await ctx.clients.github.getIssue(args.number);
      return { issue };
    },
  },
];
