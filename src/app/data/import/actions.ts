"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { write } from "@/lib/db-write";
import { importIsRunning } from "@/lib/import-lock";
import { startImport } from "@/lib/start-import";

/** `mode` is "recent" (the last few months, what the nightly run does) or "full" (the whole history). */
export async function runImport(formData: FormData) {
  const { orgId } = await requirePermission("data.import");
  const full = formData.get("mode") === "full";
  const started = await write("data.import", async (db) => {
    if (await importIsRunning(db)) return false;
    startImport(orgId, full);
    return true;
  });
  revalidatePath("/data/import");
  redirect(`/data/import?result=${started ? "started" : "busy"}`);
}
