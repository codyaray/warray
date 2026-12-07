"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isRole } from "@/lib/auth/permissions";
import { write } from "@/lib/db-write";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const isEmail = (v: string) => v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export async function renameOrg(formData: FormData) {
  const name = text(formData, "name").slice(0, 120);
  if (!name) return;
  await write("org.manage", async (db) => {
    await db.query("update app.orgs set name = $1 where id = app.current_org_id()", [name]);
  });
  revalidatePath("/", "layout");
}

export async function addMember(formData: FormData) {
  const email = text(formData, "email");
  const role = text(formData, "role");
  if (!isEmail(email) || !isRole(role)) return;
  await write("org.manage", async (db) => {
    await db.query("select app.add_member($1, $2)", [email, role]);
  });
  revalidatePath("/settings");
}

export async function removeMember(formData: FormData) {
  const email = text(formData, "email");
  const role = text(formData, "role");
  if (!email || !isRole(role)) return;
  const removed = await write("org.manage", async (db) => {
    const { rows } = await db.query<{ ok: boolean }>("select app.remove_member($1, $2) as ok", [email, role]);
    return rows[0].ok;
  });
  if (!removed) redirect("/settings?refused=last-admin");
  revalidatePath("/settings");
}
