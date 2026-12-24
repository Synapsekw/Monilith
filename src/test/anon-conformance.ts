import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { readTestEnv, resolveTestTarget, type TestEnv } from "./test-target";

// A probe can enter a mutating function if a grant regresses. Use the
// disposable test project for both anonymous and authenticated assertions.

export type FunctionSignature = { name: string; args: string[] };

/**
 * Functions a logged-out visitor is ALLOWED to call. Empty is the correct
 * state: Pulse has no public/anonymous surface — the browser client only acts
 * as `anon` while signed out, and every route behind auth. An entry here is a
 * reviewed claim that a function must be callable by the whole internet; it
 * needs a comment saying why, and it must not be SECURITY DEFINER.
 */
export const ANON_REACHABLE_FUNCTION_ALLOWLIST: readonly string[] = [];

/**
 * Tables a logged-out visitor is ALLOWED to read rows from. Empty is the
 * correct state: RLS is default-deny and org-scoped. An entry here is a
 * reviewed claim that the table's contents are public data.
 */
export const ANON_REACHABLE_TABLE_ALLOWLIST: readonly string[] = [];

// ---------------------------------------------------------------------------
// Probe corpus: derived, never hand-maintained.
// ---------------------------------------------------------------------------

/**
 * Split a parameter list on TOP-LEVEL commas only, so `numeric(10, 2)` and
 * `default coalesce(a, b)` stay in one piece.
 */
function splitTopLevel(params: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of params) {
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) {
      out.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current);
  return out;
}

/** Index just past the `)` matching an opening paren at `openIndex - 1`. */
function findMatchingParen(sql: string, openIndex: number): number {
  let depth = 1;
  let i = openIndex;
  while (i < sql.length && depth > 0) {
    if (sql[i] === "(") depth++;
    else if (sql[i] === ")") depth--;
    i++;
  }
  return i - 1;
}

const CREATE_FUNCTION_RE =
  /create\s+(?:or\s+replace\s+)?function\s+public\.("?)([a-z0-9_]+)\1\s*\(/gi;

/**
 * Extract every `public` function declared in one migration's SQL, with the
 * NAMES of its callable parameters.
 *
 * The names matter: PostgREST resolves `POST /rest/v1/rpc/<name>` by the set of
 * keys in the JSON body. Post an empty body at a function that takes arguments
 * and you get PGRST202 ("no matches in the schema cache") whether or not anon
 * holds EXECUTE — a false pass. Posting the right keys makes the privilege
 * check actually fire, which is why 109 of the 129 probes come back as a hard
 * 42501 instead of an ambiguous 404.
 */
export function parsePublicFunctionSignatures(
  sql: string,
): FunctionSignature[] {
  // `--` comments are prose and sometimes contain example DDL.
  const stripped = sql
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");

  const signatures: FunctionSignature[] = [];
  CREATE_FUNCTION_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CREATE_FUNCTION_RE.exec(stripped)) !== null) {
    const name = match[2];
    const close = findMatchingParen(stripped, CREATE_FUNCTION_RE.lastIndex);
    const inner = stripped.slice(CREATE_FUNCTION_RE.lastIndex, close).trim();

    const args: string[] = [];
    for (const param of inner ? splitTopLevel(inner) : []) {
      const tokens = param.trim().split(/\s+/);
      // OUT parameters are results, not inputs — never sent in an RPC body.
      if (/^out$/i.test(tokens[0])) continue;
      const nameIndex = /^(in|inout|variadic)$/i.test(tokens[0]) ? 1 : 0;
      const argName = tokens[nameIndex];
      if (argName && /^[a-z_][a-z0-9_]*$/i.test(argName)) args.push(argName);
    }
    signatures.push({ name, args });
  }
  return signatures;
}

/** Union of every distinct public function signature across all migrations. */
export function collectPublicFunctionSignatures(
  sources: readonly string[],
): FunctionSignature[] {
  const seen = new Map<string, FunctionSignature>();
  for (const source of sources) {
    for (const signature of parsePublicFunctionSignatures(source)) {
      const key = `${signature.name}(${signature.args.join(",")})`;
      if (!seen.has(key)) seen.set(key, signature);
    }
  }
  return [...seen.values()];
}

/**
 * Read the table names out of the generated `Database` type. Hand-maintaining
 * this list would guarantee it goes stale; the generated types are regenerated
 * with every migration, so a new table is probed automatically.
 */
export function parsePublicTableNames(databaseTypesSource: string): string[] {
  // Split on \r?\n, not \n: a CRLF checkout otherwise leaves a trailing \r on
  // every line, so the anchored `$` patterns below silently match nothing and
  // the probe throws (or worse, covers zero tables). .gitattributes now pins
  // the working tree to LF, but the parser must not depend on that.
  const lines = databaseTypesSource.split(/\r?\n/);
  const start = lines.findIndex((line) => /^ {4}Tables: \{$/.test(line));
  if (start === -1) {
    throw new Error(
      "Could not find the `    Tables: {` block in database.types.ts — the " +
        "generated shape changed and the conformance probe would silently " +
        "cover nothing.",
    );
  }
  const names: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^ {4}\};$/.test(lines[i])) break; // end of the Tables block
    const key = lines[i].match(/^ {6}([a-z0-9_]+): \{$/);
    if (key) names.push(key[1]);
  }
  if (names.length === 0) {
    throw new Error("Parsed 0 tables out of the `Tables` block.");
  }
  return names;
}

export function readMigrationSources(repoRoot = process.cwd()): string[] {
  const dir = resolve(repoRoot, "supabase/migrations");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => readFileSync(join(dir, f), "utf8"));
}

export function readDatabaseTypesSource(repoRoot = process.cwd()): string {
  return readFileSync(resolve(repoRoot, "src/types/database.types.ts"), "utf8");
}

// ---------------------------------------------------------------------------
// Verdicts
// ---------------------------------------------------------------------------

export type FunctionVerdict = "denied" | "not-exposed" | "reachable";
export type TableVerdict = "denied" | "empty" | "readable";

/**
 * Two outcomes prove a function is out of anon's reach:
 *   42501   — Postgres refused: anon holds no EXECUTE.
 *   PGRST202 — PostgREST has no such function in the anon schema cache. Every
 *              `returns trigger` function answers this (PostgREST never exposes
 *              trigger functions at all), as does a signature dropped by a later
 *              migration.
 * Anything else — above all a 200 — means the call reached the function body.
 * An unrelated Postgres error (a cast failure on our null arguments, say) is
 * still a FAILURE: it can only be raised *after* the privilege check passed.
 * Same reasoning the pre-existing grants test documents.
 */
export function classifyFunctionProbe(outcome: {
  status: number;
  code: string | null;
}): FunctionVerdict {
  if (outcome.code === "42501") return "denied";
  if (outcome.code === "PGRST202") return "not-exposed";
  return "reachable";
}

/**
 * `[]` is what default-deny RLS looks like over the REST API: the table grant
 * exists, but no policy admits anon, so zero rows come back. 42501 is the
 * harder denial (no grant at all, or a policy expression calling a function
 * anon cannot execute). One or more rows is a live data leak.
 */
export function classifyTableProbe(outcome: {
  status: number;
  code: string | null;
  rows: number | null;
}): TableVerdict {
  if (outcome.rows !== null) return outcome.rows === 0 ? "empty" : "readable";
  if (outcome.code === "42501") return "denied";
  return "readable";
}

// ---------------------------------------------------------------------------
// Target resolution
// ---------------------------------------------------------------------------

export function resolveConformanceTarget(env: TestEnv = readTestEnv()) {
  return resolveTestTarget(env);
}

// ---------------------------------------------------------------------------
// Bounded parallelism
// ---------------------------------------------------------------------------

/**
 * Map over `items` with at most `limit` promises in flight, preserving input
 * order. The probes are ~180 network calls; unbounded they trip Supabase rate
 * limiting and the run reports throttling as a security finding.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from(
    { length: Math.max(1, Math.min(limit, items.length)) },
    async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await fn(items[index], index);
      }
    },
  );
  await Promise.all(workers);
  return results;
}
