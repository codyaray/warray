#!/usr/bin/env node
// Opens or updates the pull request that brings a project up to date with dev-kit. Run by
// .github/workflows/dev-kit-sync.yml in a clean checkout of the default branch. Shared: edit it in dev-kit.
//
//   node scripts/dev-kit-pr.ts <patch file>
//
// Rule-only updates are opened ready, so auto-merge takes them. Anything else can run with the repo's secrets, so it
// is opened as a draft: review it, then mark it ready. A closed pull request is not reopened for the same content.

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const BRANCH = "dev-kit-sync";
const TITLE = "Sync from dev-kit";

export const needsReview = (files: string[]) => !files.every((f) => f.startsWith(".claude/rules/"));

type Pull = { number: number; state: "OPEN" | "CLOSED" | "MERGED"; isDraft: boolean };

function run(command: string, args: string[], allowFailure = false): { ok: boolean; out: string } {
  const res = spawnSync(command, args, { encoding: "utf8" });
  if (res.status !== 0 && !allowFailure) throw new Error(`${command} ${args.join(" ")}: ${res.stderr || res.error?.message}`);
  return { ok: res.status === 0, out: res.stdout ?? "" };
}

function main(patch: string): void {
  run("git", ["apply", "--index", patch]);
  const files = run("git", ["diff", "--cached", "--name-only"]).out.split("\n").filter(Boolean);
  if (files.length === 0) return console.log("Already in sync.");
  const review = needsReview(files);
  const latest = (JSON.parse(run("gh", ["pr", "list", "--head", BRANCH, "--state", "all", "--limit", "1", "--json", "number,state,isDraft"]).out) as Pull[])[0];
  const pushed = run("git", ["fetch", "--quiet", "origin", BRANCH], true).ok;
  if (pushed && latest && latest.state !== "MERGED" && run("git", ["diff", "--cached", "--quiet", "FETCH_HEAD", "--", ...files], true).ok) {
    return console.log(`Pull request #${latest.number} (${latest.state.toLowerCase()}) already has this update.`);
  }
  const open = latest?.state === "OPEN" ? latest : undefined;
  // Hold an open pull request before the new content reaches it, or auto-merge could take it first.
  if (open && review && !open.isDraft) {
    run("gh", ["pr", "merge", String(open.number), "--disable-auto"], true);
    run("gh", ["pr", "ready", String(open.number), "--undo"]);
  }
  run("git", ["switch", "--quiet", "-C", BRANCH]);
  run("git", ["-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com", "commit", "--quiet", "-m", TITLE]);
  run("git", ["push", "--quiet", "--force", "origin", BRANCH]);

  const body = [
    review ? "Includes scripts, workflows or config, so it waits for review. Mark it ready to let it merge." : "Rule updates only.",
    "",
    ...files.map((f) => `- \`${f}\``),
  ].join("\n");
  if (open) {
    run("gh", ["pr", "edit", String(open.number), "--body", body]);
    if (!review && open.isDraft) run("gh", ["pr", "ready", String(open.number)]);
    return console.log(`Updated pull request #${open.number}.`);
  }
  const create = ["pr", "create", "--head", BRANCH, "--title", TITLE, "--body", body];
  // Private repos on a free plan have no drafts. They have no required checks either, so nothing merges by itself.
  const created = review ? run("gh", [...create, "--draft"], true) : { ok: false, out: "" };
  console.log(created.ok ? created.out : run("gh", create).out);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main(path.resolve(process.argv[2] ?? ""));
}
