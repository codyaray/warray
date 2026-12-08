"use server";

import { revalidatePath } from "next/cache";
import { write } from "@/lib/db-write";
import { isSection, parseTarget } from "@/lib/owner";

/** Write a note about a property group, a building or a unit. */
export async function addNote(formData: FormData) {
  const body = String(formData.get("body") ?? "").trim().slice(0, 2000);
  const section = formData.get("section");
  const target = parseTarget(String(formData.get("about") ?? ""));
  if (!body || !isSection(section) || !target) return;
  await write("owner.write", async (db) => {
    // Selecting the subject keeps a note from pointing at something this organization does not have.
    const subject = {
      group: "select $3::int, null::bigint, null::bigint from app.property_groups where group_id = $3",
      property: "select null::int, property_id, null::bigint from silver.properties where property_id = $3 limit 1",
      unit: "select null::int, property_id, unit_id from silver.units where unit_id = $3 limit 1",
    }[target.kind];
    await db.query(
      `insert into app.owner_notes (section, body, group_id, property_id, unit_id) select $1, $2, s.* from (${subject}) s`,
      [section, body, target.id]);
  });
  revalidatePath("/owner");
}

/** Mark a note done, or open it again. */
export async function setNoteDone(formData: FormData) {
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) return;
  const done = formData.get("done") === "1";
  await write("owner.write", async (db) => {
    await db.query("update app.owner_notes set done_at = case when $2 then now() end where id = $1", [id, done]);
  });
  revalidatePath("/owner");
}
