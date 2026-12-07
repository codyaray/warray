#!/usr/bin/env node
// Sends env values from the gitignored dotenv files to where they are used. Shared by every project: edit it in dev-kit.
//
//   node scripts/env-sync.ts github|vercel|vault [--only=NAME[,NAME...]] [--target=preview|production] [--dry-run]
//
// config/env-vars.ts (optional) declares the project's variables as `export const ENV_VARS: EnvVar[]`: a name, "secret"
// or "config", and destinations. The variables the standard setup needs (STANDARD_VARS) are declared here.
//
// Values come from .env.shared, overridden by .env.preview or .env.prod for that target. GitHub and Vault take
// production's. A worktree without a file reads the main checkout's. Values are never printed or put on a command line.
// Syncs only add and overwrite: a variable you stop declaring stays at the destination until deleted there.
// These write live secrets, so run them on purpose.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseEnv } from "node:util";

export type Target = "preview" | "production";
export type Destination =
  | { kind: "github" }
  /** Dependabot-triggered runs read Dependabot secrets, not Actions secrets. Secrets only. */
  | { kind: "github-dependabot" }
  | { kind: "vercel"; target: Target }
  /** Supabase Vault of the linked project; `vaultName` is what SQL looks it up by. */
  | { kind: "vault"; vaultName: string };
export type EnvVar = {
  name: string;
  /** "secret" is stored write-only; "config" can be read back. NEXT_PUBLIC_* is always "config". */
  type: "secret" | "config";
  description?: string;
  group?: string;
  destinations: readonly Destination[];
};

export const STANDARD_VARS: EnvVar[] = [
  {
    name: "GH_TOKEN_AUTO_MERGE",
    type: "secret",
    description: "Fine-grained token (Contents and Pull requests write) that .github/workflows/auto-merge.yml merges with.",
    destinations: [{ kind: "github" }, { kind: "github-dependabot" }],
  },
];

export const TOOLS = ["github", "vercel", "vault"] as const;
export type Tool = (typeof TOOLS)[number];
const TARGETS: Target[] = ["preview", "production"];
const TARGET_FILE: Record<Target, string> = { preview: ".env.preview", production: ".env.prod" };
const USAGE = "Usage: node scripts/env-sync.ts github|vercel|vault [--only=NAME[,NAME...]] [--target=preview|production] [--dry-run]";

export type Args = { tool: Tool; only: string[] | null; target: Target | null; dryRun: boolean };

/** A mistyped scoping flag must never fall back to syncing everything, so anything not understood is an error. */
export function parseArgs(argv: string[]): Args {
  const [tool, ...rest] = argv.filter((a) => a !== "--");
  if (!TOOLS.includes(tool as Tool)) throw new Error(USAGE);
  const args: Args = { tool: tool as Tool, only: null, target: null, dryRun: false };
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--dry-run") {
      args.dryRun = true;
      continue;
    }
    const match = /^--(only|target)(?:=(.*))?$/.exec(rest[i]);
    if (!match) throw new Error(`Unknown argument ${rest[i]}\n${USAGE}`);
    const value = match[2] ?? rest[++i];
    if (!value || value.startsWith("--")) throw new Error(`--${match[1]} needs a value`);
    if (match[1] === "only") {
      if (args.only) throw new Error("--only given more than once");
      args.only = value.split(",").map((s) => s.trim());
    } else {
      if (args.tool !== "vercel") throw new Error("--target applies to vercel only");
      if (!TARGETS.includes(value as Target)) throw new Error(`Unknown target ${value}`);
      args.target = value as Target;
    }
  }
  return args;
}

/** Project declarations over the standard ones, matched by name. */
export function declarations(project: EnvVar[]): EnvVar[] {
  const names = project.map((v) => v.name);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice) throw new Error(`config/env-vars.ts declares ${twice} twice`);
  const all = [...STANDARD_VARS.filter((v) => !names.includes(v.name)), ...project];
  for (const v of all) {
    // Next.js inlines NEXT_PUBLIC_* at build time, and a Vercel secret reads as a placeholder in a CI build.
    if (v.type === "secret" && v.name.startsWith("NEXT_PUBLIC_")) throw new Error(`${v.name} is public, so it can't be a secret`);
    if (v.type !== "secret" && v.destinations.some((d) => d.kind === "github-dependabot")) throw new Error(`${v.name}: only secrets go to Dependabot`);
  }
  return all;
}

export type Step = { variable: EnvVar; destination: Destination; target: Target };

/** What a run would write. A name in `only` that doesn't go to this tool is an error. */
export function plan(vars: EnvVar[], args: Args): Step[] {
  const steps = vars.flatMap((variable) =>
    variable.destinations
      .filter((d) => d.kind === args.tool || (args.tool === "github" && d.kind === "github-dependabot"))
      .map((destination) => ({ variable, destination, target: destination.kind === "vercel" ? destination.target : ("production" as Target) }))
      .filter((step) => !args.target || step.target === args.target),
  );
  if (!args.only) return steps;
  const unknown = args.only.filter((name) => !steps.some((s) => s.variable.name === name));
  if (unknown.length) throw new Error(`Not synced to ${args.tool}: ${unknown.join(", ")}`);
  return steps.filter((s) => args.only!.includes(s.variable.name));
}

/** .env.shared then the target's file; empty values count as unset, so an empty override hides nothing. */
export function loadEnv(target: Target, dirs: string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const name of [".env.shared", TARGET_FILE[target]]) {
    const file = dirs.map((dir) => path.join(dir, name)).find((f) => existsSync(f));
    if (!file) continue;
    for (const [key, value] of Object.entries(parseEnv(readFileSync(file, "utf8")))) if (value) values[key] = value as string;
  }
  return values;
}

function run(command: string, args: string[], input?: string): void {
  const res = spawnSync(command, args, { input, encoding: "utf8" });
  if (res.status !== 0) throw new Error(`${command} ${args[0]} ${args[1]} failed:\n${res.stderr || res.stdout || res.error?.message}`);
}

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function vaultSql(name: string, value: string, description: string): string {
  return `do $sync$
declare existing uuid;
begin
  select id into existing from vault.decrypted_secrets where name = ${quote(name)};
  if existing is null then
    perform vault.create_secret(${quote(value)}, ${quote(name)}, ${quote(description)});
  else
    perform vault.update_secret(existing, ${quote(value)}, ${quote(name)}, ${quote(description)});
  end if;
end $sync$;
`;
}

function write({ variable, destination, target }: Step, value: string): void {
  const { name, type } = variable;
  if (destination.kind === "github" || destination.kind === "github-dependabot") {
    const app = destination.kind === "github-dependabot" ? ["--app", "dependabot"] : [];
    run("gh", [type === "secret" ? "secret" : "variable", "set", name, ...app], value);
  } else if (destination.kind === "vercel") {
    // Fine to fail: it may not exist yet.
    spawnSync("npx", ["vercel", "env", "rm", name, target, "--yes"], { stdio: "ignore" });
    // The empty argument means every preview branch.
    const where = target === "preview" ? [name, target, ""] : [name, target];
    run("npx", ["vercel", "env", "add", ...where, "--yes", "--type", type], value);
  } else {
    const dir = mkdtempSync(path.join(tmpdir(), "env-sync-"));
    try {
      const file = path.join(dir, "secret.sql");
      writeFileSync(file, vaultSql(destination.vaultName, value, variable.description ?? name), { mode: 0o600 });
      run("npx", ["supabase", "db", "query", "--linked", "--file", file]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

/** This checkout, then the main one: gitignored env files live there. */
function envDirs(): string[] {
  const res = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" });
  return res.status === 0 ? [process.cwd(), path.dirname(res.stdout.trim())] : [process.cwd()];
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const config = path.resolve("config/env-vars.ts");
  const project = existsSync(config) ? ((await import(pathToFileURL(config).href)) as { ENV_VARS: EnvVar[] }).ENV_VARS : [];
  const steps = plan(declarations(project), args);
  const dirs = envDirs();
  const env: Record<Target, Record<string, string>> = { preview: loadEnv("preview", dirs), production: loadEnv("production", dirs) };
  const missing: string[] = [];
  for (const step of steps) {
    const label = `${step.variable.name} -> ${step.destination.kind}${step.destination.kind === "vercel" ? ` ${step.target}` : ""}`;
    const value = env[step.target][step.variable.name];
    if (!value) {
      missing.push(label);
      continue;
    }
    if (!args.dryRun) write(step, value);
    console.log(`${args.dryRun ? "would set" : "set"} ${label}`);
  }
  for (const label of missing) console.log(`no value, skipped ${label}`);
  if (steps.length === 0) console.log(`Nothing declared for ${args.tool}.`);
  if (missing.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
}
