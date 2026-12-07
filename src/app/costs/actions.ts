"use server";

import { revalidatePath } from "next/cache";
import { write } from "@/lib/db-write";

const FIELDS = ["account_number", "account_name", "account_class", "expense_group", "vendor", "description"];

export async function addRule(formData: FormData) {
  const field = String(formData.get("match_field") ?? "");
  const pattern = String(formData.get("pattern") ?? "").trim().slice(0, 200);
  const costType = String(formData.get("cost_type") ?? "").trim().slice(0, 80);
  const priority = Number(formData.get("priority") ?? 50);
  if (!FIELDS.includes(field) || !pattern || !costType || !Number.isFinite(priority)) return;
  try { new RegExp(pattern); } catch { return; } // JavaScript and Postgres regular expressions agree on the simple forms used here
  await write("cost_rules.write", async (db) => {
    await db.query("insert into app.cost_type_rules (priority, match_field, pattern, cost_type) values ($1, $2, $3, $4)", [Math.trunc(priority), field, pattern, costType]);
    await db.query("select gold.refresh_cost_lines()"); // rebuild this organization's classified lines
  });
  revalidatePath("/costs", "layout");
}

export async function deleteRule(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  await write("cost_rules.write", async (db) => {
    await db.query("delete from app.cost_type_rules where id = $1", [id]);
    await db.query("select gold.refresh_cost_lines()");
  });
  revalidatePath("/costs", "layout");
}
