"use server";

import { revalidatePath } from "next/cache";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { parseNoticeMinutes, parseWatchedSpells, writeWatchedCooldowns } from "./watched";

// La session est vérifiée ici même : une Server Action est un point d'entrée HTTP à part entière.

export type WatchedCooldownsState = { error?: string; saved?: boolean };

/** Enregistre les cooldowns suivis (cases cochées, par sort) et le délai du rappel. */
export async function saveWatchedCooldownsAction(_previous: WatchedCooldownsState, formData: FormData): Promise<WatchedCooldownsState> {
  const session = await requireSession();
  const rawMinutes = formData.get("noticeMinutes");
  const minutes = parseNoticeMinutes(typeof rawMinutes === "string" ? rawMinutes.slice(0, 20) : "");
  if (!minutes.ok) return { error: minutes.error };
  const spells = parseWatchedSpells(formData.getAll("spells").slice(0, 1_000));
  await writeWatchedCooldowns(getDatabase(), { spells, noticeMinutes: minutes.value }, new Date());
  console.log(JSON.stringify({ event: "settings.cooldowns.watched", userId: session.userId, spells, noticeMinutes: minutes.value }));
  revalidatePath("/settings");
  revalidatePath("/accounts");
  revalidatePath("/");
  return { saved: true };
}
