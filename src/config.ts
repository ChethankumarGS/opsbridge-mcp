import { readFileSync } from "node:fs";

export interface OpsBridgeConfig {
  tools: {
    githubIssues: boolean;
    notionDocs: boolean;
    mongoQuery: boolean;
  };
  github: { readOnly: true };
  notion: { readOnly: true };
  mongo: {
    allowedCollections: string[];
    maxLimit: number;
    deniedOperators: string[];
  };
}

export const DEFAULT_CONFIG: OpsBridgeConfig = {
  tools: { githubIssues: true, notionDocs: true, mongoQuery: true },
  github: { readOnly: true },
  notion: { readOnly: true },
  mongo: {
    allowedCollections: [],
    maxLimit: 50,
    deniedOperators: ["$where", "$function", "$accumulator"],
  },
};

export function loadConfig(path = "opsbridge.config.json"): OpsBridgeConfig {
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    return {
      ...DEFAULT_CONFIG,
      ...raw,
      tools: { ...DEFAULT_CONFIG.tools, ...(raw.tools ?? {}) },
      mongo: { ...DEFAULT_CONFIG.mongo, ...(raw.mongo ?? {}) },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}
