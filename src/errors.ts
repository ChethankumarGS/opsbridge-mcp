/**
 * Recoverable tool error. Every failure carries a machine-readable `code`
 * and an actionable `hint` so the calling agent can fix its call and retry
 * without human help.
 */
export class ToolError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly hint: string,
  ) {
    super(message);
    this.name = "ToolError";
  }

  toJSON() {
    return { error: { code: this.code, message: this.message, hint: this.hint } };
  }
}

export function asToolError(e: unknown): ToolError {
  if (e instanceof ToolError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  return new ToolError(
    "UPSTREAM_FAILURE",
    msg,
    "The upstream service call failed. Check credentials and network, then retry the same call.",
  );
}
