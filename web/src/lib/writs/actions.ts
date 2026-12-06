"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { loadResetRule, setCheck } from "@/lib/checklists/store";
import { ITEM_NAMES, TURN_INS, WRITS } from "./data";
import { trackWrits, untrackAllWrits, writTaskLabel } from "./tracking";
import { zoneLabel } from "./view";

// Suivi du jour des commissions. Chaque action vérifie la session elle-même : une Server Action est un
// point d'entrée HTTP à part entière, joignable sans passer par la page qui l'affiche.

const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const WRIT_BY_ID = new Map(WRITS.map((writ) => [writ.id, writ]));

export type WritFormState = { error?: string; saved?: string };

const refresh = () => {
  revalidatePath("/writs");
  revalidatePath("/checklists");
  revalidatePath("/characters/[id]", "page");
};

const ids = (formData: FormData, name: string) =>
  formData
    .getAll(name)
    .slice(0, 500)
    .map((value) => id.safeParse(value))
    .flatMap((result) => (result.success ? [result.data] : []));

/** Suit les commissions du formulaire pour les personnages cochés ; l'intitulé vient des données, pas du formulaire. */
export async function trackWritsAction(_previous: WritFormState, formData: FormData): Promise<WritFormState> {
  await requireSession();
  const writs = ids(formData, "writ").flatMap((writId) => {
    const writ = WRIT_BY_ID.get(writId);
    if (!writ) return [];
    const turnIn = writ.turnIn === null ? null : TURN_INS[writ.turnIn];
    return [{ writId, label: writTaskLabel(ITEM_NAMES[writ.item]?.[0] ?? `Objet ${writ.item}`, turnIn ? zoneLabel(turnIn.zone) : null) }];
  });
  const result = await getDatabase().transaction((tx) => trackWrits(tx, writs, ids(formData, "characters"), new Date()));
  if (!result.ok) return { error: result.error };
  refresh();
  const parts = [result.created > 0 && `${result.created} ajoutée${result.created > 1 ? "s" : ""}`, result.extended > 0 && `${result.extended} déjà suivie${result.extended > 1 ? "s" : ""}`];
  return { saved: `Suivi du jour : ${parts.filter(Boolean).join(", ")}.` };
}

/** Coche ou décoche la remise du jour d'une commission suivie, pour un personnage. */
export async function toggleWritAction(formData: FormData): Promise<void> {
  await requireSession();
  const itemId = id.safeParse(formData.get("id"));
  const characterId = id.safeParse(formData.get("characterId"));
  if (!itemId.success || !characterId.success) return;
  const db = getDatabase();
  if (await setCheck(db, itemId.data, characterId.data, formData.get("done") === "1", new Date(), await loadResetRule(db))) refresh();
}

/** Retire toutes les commissions du suivi du jour. */
export async function untrackWritsAction(): Promise<void> {
  await requireSession();
  await untrackAllWrits(getDatabase());
  refresh();
}
