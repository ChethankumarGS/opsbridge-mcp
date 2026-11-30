/**
 * OpsBridge eval runner.
 *
 * Runs every case in cases.json against the REAL tool handlers with mocked
 * upstream clients, and checks results, error codes, and recovery hints.
 * No network, no credentials: backend behaviour comes from each case's mock.
 *
 * Usage: npm run eval
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { callTool } from "../src/callTool.js";
import { ToolError } from "../src/errors.js";
import { allTools } from "../src/tools/index.js";
import { DEFAULT_CONFIG, type OpsBridgeConfig } from "../src/config.js";
import type { Clients, IssueSummary, NotionPage } from "../src/clients.js";

interface MockError {
  code: string;
  message: string;
  hint: string;
}

interface EvalCase {
  id: string;
  tool: string;
  args?: Record<string, unknown>;
  mock?: {
    github?: { issues?: IssueSummary[]; error?: MockError };
    notion?: { searchResults?: NotionPage[]; pages?: Record<string, { title: string; markdown: string }>; error?: MockError };
    mongo?: { collections?: Record<string, Record<string, unknown>[]>; error?: MockError };
  };
  configOverride?: Partial<OpsBridgeConfig> & { mongo?: Partial<OpsBridgeConfig["mongo"]> };
  expect: {
    ok?: boolean;
    resultLength?: number;
    resultContains?: unknown;
    textIncludes?: string;
    errorCode?: string;
    hintIncludes?: string;
  };
}

function matches(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([k, v]) => {
    const actual = doc[k];
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const ops = v as Record<string, unknown>;
      if ("$ne" in ops) return actual !== ops.$ne;
      if ("$in" in ops) return (ops.$in as unknown[]).includes(actual);
      if ("$gt" in ops) return (actual as number) > (ops.$gt as number);
      if ("$lt" in ops) return (actual as number) < (ops.$lt as number);
      return JSON.stringify(actual) === JSON.stringify(v);
    }
    return actual === v;
  });
}

function mockClients(c: EvalCase): Clients {
  const err = (e?: MockError) => {
    if (e) throw new ToolError(e.code, e.message, e.hint);
  };
  return {
    github: {
      async listIssues({ state = "open", labels = [], limit }) {
        err(c.mock?.github?.error);
        let out = c.mock?.github?.issues ?? [];
        if (state !== "all") out = out.filter((i) => i.state === state);
        for (const l of labels) out = out.filter((i) => i.labels.includes(l));
        return out.slice(0, limit);
      },
      async getIssue(number) {
        err(c.mock?.github?.error);
        const found = (c.mock?.github?.issues ?? []).find((i) => i.number === number);
        if (!found)
          throw new ToolError(
            "ISSUE_NOT_FOUND",
            `Issue #${number} not found.`,
            "Check the issue number with github_list_issues, then retry with a number that exists.",
          );
        return { ...found, body: `Body of issue #${number}` };
      },
    },
    notion: {
      async search(_query, limit) {
        err(c.mock?.notion?.error);
        return (c.mock?.notion?.searchResults ?? []).slice(0, limit);
      },
      async getPageMarkdown(pageId) {
        err(c.mock?.notion?.error);
        const p = c.mock?.notion?.pages?.[pageId];
        if (!p)
          throw new ToolError(
            "PAGE_NOT_FOUND",
            `Page ${pageId} not found.`,
            "Check the page id, and make sure the page is shared with the integration in Notion, then retry.",
          );
        return { page: { id: pageId, title: p.title, url: `https://notion.so/${pageId}`, lastEdited: "2026-01-01" }, markdown: p.markdown };
      },
    },
    mongo: {
      async find(collection, filter, limit) {
        err(c.mock?.mongo?.error);
        const docs = c.mock?.mongo?.collections?.[collection] ?? [];
        return docs.filter((d) => matches(d, filter)).slice(0, limit);
      },
    },
  };
}

function firstArray(v: unknown): unknown[] | undefined {
  if (Array.isArray(v)) return v;
  if (v && typeof v === "object") {
    for (const val of Object.values(v)) {
      const found = firstArray(val);
      if (found) return found;
    }
  }
  return undefined;
}

function subsetMatch(expected: unknown, actual: unknown): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      expected.length === actual.length &&
      expected.every((e, i) => subsetMatch(e, actual[i]))
    );
  }
  if (expected && typeof expected === "object") {
    if (!actual || typeof actual !== "object") return false;
    return Object.entries(expected as Record<string, unknown>).every(([k, v]) =>
      subsetMatch(v, (actual as Record<string, unknown>)[k]),
    );
  }
  return expected === actual;
}

async function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const cases: EvalCase[] = JSON.parse(readFileSync(join(here, "cases.json"), "utf8"));
  const tools = new Map(allTools().map((t) => [t.name, t]));
  let passed = 0;
  const failures: string[] = [];

  for (const c of cases) {
    const def = tools.get(c.tool);
    const fail = (why: string) => failures.push(`${c.id} [${c.tool}]: ${why}`);
    if (!def) {
      fail("unknown tool");
      continue;
    }
    const config: OpsBridgeConfig = {
      ...DEFAULT_CONFIG,
      ...(c.configOverride ?? {}),
      tools: { ...DEFAULT_CONFIG.tools, ...(c.configOverride?.tools ?? {}) },
      mongo: { ...DEFAULT_CONFIG.mongo, ...(c.configOverride?.mongo ?? {}) },
    };
    try {
      const result = await callTool(def, c.args ?? {}, { clients: mockClients(c), config });
      if (c.expect.errorCode) {
        fail(`expected error ${c.expect.errorCode} but call succeeded`);
        continue;
      }
      if (c.expect.resultLength !== undefined) {
        const arr = firstArray(result);
        if (!arr || arr.length !== c.expect.resultLength) {
          fail(`expected result length ${c.expect.resultLength}, got ${arr?.length ?? "no array"}`);
          continue;
        }
      }
      if (c.expect.resultContains !== undefined && !subsetMatch(c.expect.resultContains, result)) {
        fail(`result did not contain ${JSON.stringify(c.expect.resultContains)}`);
        continue;
      }
      if (c.expect.textIncludes && !JSON.stringify(result).includes(c.expect.textIncludes)) {
        fail(`result text missing "${c.expect.textIncludes}"`);
        continue;
      }
      passed++;
    } catch (e) {
      if (e instanceof ToolError && c.expect.errorCode) {
        if (e.code !== c.expect.errorCode) {
          fail(`expected error ${c.expect.errorCode}, got ${e.code}`);
          continue;
        }
        if (c.expect.hintIncludes && !e.hint.includes(c.expect.hintIncludes)) {
          fail(`hint missing "${c.expect.hintIncludes}" (hint: "${e.hint}")`);
          continue;
        }
        passed++;
      } else {
        fail(`unexpected error: ${e instanceof Error ? e.message : e}`);
      }
    }
  }

  console.log(`\nOpsBridge evals: ${passed}/${cases.length} passed`);
  for (const f of failures) console.log(`FAIL ${f}`);
  if (failures.length) process.exit(1);
}

main();
