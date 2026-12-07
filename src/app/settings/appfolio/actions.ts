"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseCredentials } from "@/lib/appfolio-credentials";
import { write } from "@/lib/db-write";

// Takes the FormData itself, never its values as arguments: `next dev` logs an action's arguments, and a FormData logs
// as {}. Nothing from the form goes into a URL, a log line or an error.
export async function saveAppFolioCredentials(formData: FormData) {
  const c = parseCredentials(formData.get("subdomain"), formData.get("client_id"), formData.get("client_secret"));
  if (!c) redirect("/settings/appfolio?result=invalid");
  await write("org.manage", async (db) => {
    await db.query("select app.set_appfolio_credentials($1, $2, $3)", [c.subdomain, c.clientId, c.clientSecret]);
  });
  revalidatePath("/settings/appfolio");
  redirect("/settings/appfolio?result=saved");
}
