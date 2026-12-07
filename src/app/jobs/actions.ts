"use server";

import { revalidatePath } from "next/cache";
import { write } from "@/lib/db-write";

const TYPES = ["capital", "repair", "turn", "other"];

/** Give a job a name and a type ("Replaced windows", capital). Blank name removes it. */
export async function nameJob(formData: FormData) {
  const key = String(formData.get("key") ?? "");
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const type = String(formData.get("type") ?? "repair");
  if (!/^(turn|wo|sug):/.test(key)) return;
  await write("maintenance.write", async (db) => {
    if (!name) await db.query("delete from app.job_names where job_key = $1", [key]);
    else await db.query(
      `insert into app.job_names (job_key, name, job_type) values ($1, $2, $3)
       on conflict (org_id, job_key) do update set name = $2, job_type = $3, updated_at = now()`, [key, name, TYPES.includes(type) ? type : "repair"]);
  });
  revalidatePath("/jobs", "layout");
}
