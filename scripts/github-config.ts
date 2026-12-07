#!/usr/bin/env node
// The standard GitHub setup: branch protection and repository settings, applied from git instead of clicked in
// Settings. Shared by every project: edit it in claude-rules.
//
//   node scripts/github-config.ts diff   show what a push would change (read-only)
//   node scripts/github-config.ts push   apply it (needs `gh auth login` as a repo admin)
//
// The project's choices are in config/github.json (optional):
//   { "protect": "auto", "requiredChecks": ["Test and coverage"] }
// `protect` is the switch. "auto" (the default) protects a public repo and leaves a private one alone, since GitHub
// charges for rulesets on private repos; true protects either way (a paid plan); false never does.
// `requiredChecks` are workflow job names. Each must run on every pull request (no path filter), or pull requests
// wait on it forever. With none listed, nothing is required and auto-merge stays off.
//
// A protected default branch can't be deleted or force-pushed, takes changes only through pull requests with every
// review thread resolved, and applies to admins too. Only the ruleset named "main" is managed; this never deletes one.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CONFIG_FILE = "config/github.json";
/** The GitHub Actions app: only a workflow job can satisfy a required check, not a status posted by something else. */
const ACTIONS_APP_ID = 15368;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Ruleset = { name: string; [key: string]: Json };

function fail(message: string): never {
  console.error(`✗ ${message}`);
  process.exit(1);
}

function gh(args: string[], input?: string): string {
  const res = spawnSync("gh", args, { encoding: "utf8", input });
  if (res.status !== 0) fail(`gh ${args.join(" ")}: ${res.stderr.trim()}`);
  return res.stdout;
}

function repoName(): string {
  return process.env.GITHUB_REPOSITORY || gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]).trim();
}

export type Config = { protect: "auto" | boolean; requiredChecks: string[] };

export function parseConfig(json: string): Config {
  const { protect = "auto", requiredChecks = [] } = JSON.parse(json) as Partial<Config>;
  if (protect !== "auto" && typeof protect !== "boolean") throw new Error(`${CONFIG_FILE}: protect must be "auto", true or false`);
  if (!Array.isArray(requiredChecks) || requiredChecks.some((c) => typeof c !== "string")) {
    throw new Error(`${CONFIG_FILE}: requiredChecks must be a list of job names`);
  }
  return { protect, requiredChecks };
}

/** What the repository should look like, given its visibility. */
export function desired(config: Config, visibility: string) {
  const protect = config.protect === "auto" ? visibility.toLowerCase() === "public" : config.protect;
  const settings: { [key: string]: Json } = { delete_branch_on_merge: true };
  if (protect) settings.allow_auto_merge = config.requiredChecks.length > 0;
  // A workflow gets write access only where it declares `permissions:`, and can't approve pull requests.
  const workflowPermissions: { [key: string]: Json } = { default_workflow_permissions: "read", can_approve_pull_request_reviews: false };
  const rules: Json[] = [
    { type: "deletion" },
    { type: "non_fast_forward" },
    {
      type: "pull_request",
      parameters: {
        required_approving_review_count: 0,
        dismiss_stale_reviews_on_push: true,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: true,
      },
    },
  ];
  if (config.requiredChecks.length > 0) {
    rules.push({
      type: "required_status_checks",
      parameters: {
        strict_required_status_checks_policy: false,
        required_status_checks: config.requiredChecks.map((context) => ({ context, integration_id: ACTIONS_APP_ID })),
      },
    });
  }
  const rulesets: Ruleset[] = protect
    ? [{ name: "main", target: "branch", enforcement: "active", conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } }, bypass_actors: [], rules }]
    : [];
  return { protect, settings, workflowPermissions, rulesets };
}

const identity = (v: Json): string =>
  v && typeof v === "object" && !Array.isArray(v) ? String(v.type ?? v.context ?? v.actor_id ?? "") : JSON.stringify(v);

/**
 * The live value cut down to the wanted keys, so server-added fields don't diff.
 * List items are matched to the declared item with the same type/context/actor_id; one the file
 * doesn't declare is kept whole, so it shows up as a difference.
 */
function project(live: Json | undefined, shape: Json): Json {
  if (Array.isArray(shape)) {
    const items = Array.isArray(live) ? live : [];
    return items.map((item) => {
      const match = shape.find((s) => identity(s) === identity(item));
      return match === undefined ? item : project(item, match);
    });
  }
  if (shape && typeof shape === "object") {
    const obj = live && typeof live === "object" && !Array.isArray(live) ? live : {};
    return Object.fromEntries(Object.keys(shape).map((k) => [k, project(obj[k], shape[k])]));
  }
  return live ?? null;
}

/** Order-insensitive: rules by type and checks by context, which GitHub may return reordered. */
function canonical(value: Json): Json {
  if (Array.isArray(value)) {
    return value.map(canonical).sort((a, b) => identity(a).localeCompare(identity(b)));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k])]));
  }
  return value;
}

const isMap = (v: Json | undefined): v is { [key: string]: Json } => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * What differs between two canonical values, one line per change with its path: `+` only wanted, `-` only live, `~` changed. List items are matched by `identity` (rule type, check
 * context...), the same way `project` does, so a new rule reads as one `+` line.
 */
function structDiff(have: Json | undefined, need: Json | undefined, path = ""): string[] {
  const show = (v: Json | undefined) => JSON.stringify(v);
  if (Array.isArray(have) && Array.isArray(need)) {
    const lines: string[] = [];
    for (const want of need) {
      const id = identity(want);
      const live = have.find((h) => identity(h) === id);
      if (live === undefined) lines.push(`+ ${path}[${id}]: ${show(want)}`);
      else lines.push(...structDiff(live, want, `${path}[${id}]`));
    }
    for (const live of have) {
      if (!need.some((want) => identity(want) === identity(live))) lines.push(`- ${path}[${identity(live)}]: ${show(live)}`);
    }
    return lines;
  }
  if (isMap(have) && isMap(need)) {
    const lines: string[] = [];
    for (const key of new Set([...Object.keys(have), ...Object.keys(need)])) {
      const at = path ? `${path}.${key}` : key;
      if (!(key in have)) lines.push(`+ ${at}: ${show(need[key])}`);
      else if (!(key in need)) lines.push(`- ${at}: ${show(have[key])}`);
      else lines.push(...structDiff(have[key], need[key], at));
    }
    return lines;
  }
  return JSON.stringify(have) === JSON.stringify(need) ? [] : [`~ ${path}: ${show(have)} -> ${show(need)}`];
}

/** The differences between the live workflow permissions and the declared ones, for the declared keys only. */
export function workflowPermissionsDiff(live: Json, want: { [key: string]: Json }): string[] {
  return structDiff(canonical(project(live, want)), canonical(want));
}

export function main(): void {
  const mode = process.argv[2];
  if (mode !== "diff" && mode !== "push") fail("usage: github-config.ts diff|push");
  const repo = repoName();
  const config = parseConfig(existsSync(CONFIG_FILE) ? readFileSync(CONFIG_FILE, "utf8") : "{}");
  const { visibility } = JSON.parse(gh(["api", `repos/${repo}`])) as { visibility: string };
  const { protect, settings, workflowPermissions, rulesets } = desired(config, visibility);
  console.log(`${repo} is ${visibility}; protect is ${JSON.stringify(config.protect)}: ${protect ? "protecting" : "not protecting"} the default branch`);
  let changes = 0;

  if (Object.keys(settings).length > 0) {
    const have = canonical(project(JSON.parse(gh(["api", `repos/${repo}`])) as Json, settings));
    const need = canonical(settings);
    const diff = structDiff(have, need);
    if (diff.length === 0) {
      console.log("= settings: up to date");
    } else {
      changes++;
      console.log(`~ settings: differ (- live only, + wanted only)\n${diff.join("\n")}`);
      if (mode === "push") gh(["api", "-X", "PATCH", `repos/${repo}`, "--input", "-"], JSON.stringify(settings));
    }
  }

  if (Object.keys(workflowPermissions).length > 0) {
    const diff = workflowPermissionsDiff(JSON.parse(gh(["api", `repos/${repo}/actions/permissions/workflow`])) as Json, workflowPermissions);
    if (diff.length === 0) {
      console.log("= workflow_permissions: up to date");
    } else {
      changes++;
      console.log(`~ workflow_permissions: differ (- live only, + wanted only)\n${diff.join("\n")}`);
      if (mode === "push") gh(["api", "-X", "PUT", `repos/${repo}/actions/permissions/workflow`, "--input", "-"], JSON.stringify(workflowPermissions));
    }
  }

  // A private repo on a free plan refuses the rulesets API, so only ask when there is something to manage.
  const live = rulesets.length > 0 ? (JSON.parse(gh(["api", `repos/${repo}/rulesets`, "--paginate"])) as { id: number; name: string }[]) : [];

  for (const want of rulesets) {
    const existing = live.find((r) => r.name === want.name);
    if (!existing) {
      changes++;
      console.log(`+ ${want.name}: not on ${repo} yet`);
      if (mode === "push") gh(["api", "-X", "POST", `repos/${repo}/rulesets`, "--input", "-"], JSON.stringify(want));
      continue;
    }
    const full = JSON.parse(gh(["api", `repos/${repo}/rulesets/${existing.id}`])) as Json;
    const have = canonical(project(full, want));
    const diff = structDiff(have, canonical(want));
    if (diff.length === 0) {
      console.log(`= ${want.name}: up to date`);
      continue;
    }
    changes++;
    console.log(`~ ${want.name}: differs (- live only, + wanted only)\n${diff.join("\n")}`);
    if (mode === "push") gh(["api", "-X", "PUT", `repos/${repo}/rulesets/${existing.id}`, "--input", "-"], JSON.stringify(want));
  }

  console.log(changes === 0 ? "No changes." : mode === "push" ? `Applied ${changes} change(s) to ${repo}.` : `${changes} change(s) to apply (run push).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) main();
