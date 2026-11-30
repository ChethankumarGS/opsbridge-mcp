/**
 * Client interfaces for the three upstream systems. Tools only ever see these
 * interfaces, which is what lets the eval suite exercise real handler logic
 * against mocked backends.
 */
import { MongoClient } from "mongodb";
import { ToolError } from "./errors.js";

export interface IssueSummary {
  number: number;
  title: string;
  state: string;
  labels: string[];
  url: string;
}

export interface GitHubClient {
  listIssues(opts: { state?: string; labels?: string[]; limit: number }): Promise<IssueSummary[]>;
  getIssue(number: number): Promise<IssueSummary & { body: string }>;
}

export interface NotionPage {
  id: string;
  title: string;
  url: string;
  lastEdited: string;
}

export interface NotionClient {
  search(query: string, limit: number): Promise<NotionPage[]>;
  getPageMarkdown(pageId: string): Promise<{ page: NotionPage; markdown: string }>;
}

export interface MongoClientLike {
  find(collection: string, filter: Record<string, unknown>, limit: number): Promise<Record<string, unknown>[]>;
}

export interface Clients {
  github: GitHubClient;
  notion: NotionClient;
  mongo: MongoClientLike;
}

/* ---------- Real factories (used at runtime, never in evals) ---------- */

export function realGitHubClient(): GitHubClient {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO; // "owner/name"
  if (!token || !repo) {
    throw new ToolError(
      "MISSING_CREDENTIALS",
      "GITHUB_TOKEN and GITHUB_REPO are not set.",
      "Set GITHUB_TOKEN (a fine-grained PAT with Issues read) and GITHUB_REPO=owner/name, then retry.",
    );
  }
  const api = async (path: string) => {
    const res = await fetch(`https://api.github.com${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    });
    if (!res.ok)
      throw new ToolError(
        "GITHUB_API_ERROR",
        `GitHub API returned ${res.status} for ${path}.`,
        res.status === 404
          ? "The repo or issue was not found. Check GITHUB_REPO and the issue number."
          : "Check that GITHUB_TOKEN is valid and has Issues read access.",
      );
    return res.json();
  };
  return {
    async listIssues({ state = "open", labels = [], limit }) {
      const qs = new URLSearchParams({ state, per_page: String(limit) });
      if (labels.length) qs.set("labels", labels.join(","));
      const data = (await api(`/repos/${repo}/issues?${qs}`)) as any[];
      return data
        .filter((i) => !i.pull_request)
        .map((i) => ({
          number: i.number,
          title: i.title,
          state: i.state,
          labels: (i.labels ?? []).map((l: any) => l.name),
          url: i.html_url,
        }));
    },
    async getIssue(number) {
      const i = (await api(`/repos/${repo}/issues/${number}`)) as any;
      return {
        number: i.number,
        title: i.title,
        state: i.state,
        labels: (i.labels ?? []).map((l: any) => l.name),
        url: i.html_url,
        body: i.body ?? "",
      };
    },
  };
}

export function realNotionClient(): NotionClient {
  const token = process.env.NOTION_TOKEN;
  if (!token) {
    throw new ToolError(
      "MISSING_CREDENTIALS",
      "NOTION_TOKEN is not set.",
      "Set NOTION_TOKEN to an internal integration token that shares the target pages, then retry.",
    );
  }
  const api = async (path: string, init?: RequestInit) => {
    const res = await fetch(`https://api.notion.com/v1${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
    });
    if (!res.ok)
      throw new ToolError(
        "NOTION_API_ERROR",
        `Notion API returned ${res.status} for ${path}.`,
        res.status === 404
          ? "The page was not found or is not shared with the integration. Share it in Notion, then retry."
          : "Check that NOTION_TOKEN is valid.",
      );
    return res.json();
  };
  const titleOf = (p: any): string =>
    Object.values(p.properties ?? {})
      .filter((pr: any) => pr.type === "title")
      .flatMap((pr: any) => pr.title ?? [])
      .map((t: any) => t.plain_text)
      .join("") || "(untitled)";
  return {
    async search(query, limit) {
      const data = (await api("/search", {
        method: "POST",
        body: JSON.stringify({ query, filter: { property: "object", value: "page" }, page_size: limit }),
      })) as any;
      return (data.results ?? []).map((p: any) => ({
        id: p.id,
        title: titleOf(p),
        url: p.url,
        lastEdited: p.last_edited_time,
      }));
    },
    async getPageMarkdown(pageId) {
      const p = (await api(`/pages/${pageId}`)) as any;
      const blocks = (await api(`/blocks/${pageId}/children?page_size=100`)) as any;
      const markdown = (blocks.results ?? [])
        .map((b: any) => {
          const t = b.type;
          const text = (b[t]?.rich_text ?? []).map((r: any) => r.plain_text).join("");
          return t?.startsWith("heading") ? `# ${text}` : text ? `- ${text}` : "";
        })
        .filter(Boolean)
        .join("\n");
      return { page: { id: p.id, title: titleOf(p), url: p.url, lastEdited: p.last_edited_time }, markdown };
    },
  };
}

export function realMongoClient(): MongoClientLike {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new ToolError(
      "MISSING_CREDENTIALS",
      "MONGODB_URI is not set.",
      "Set MONGODB_URI to a read-only user's connection string, then retry.",
    );
  }
  let client: MongoClient | undefined;
  return {
    async find(collection, filter, limit) {
      client ??= new MongoClient(uri);
      const db = client.db(process.env.MONGODB_DB || undefined);
      return db.collection(collection).find(filter).limit(limit).toArray();
    },
  };
}
