"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { getDatabase } from "@/db/client";
import * as t from "@/db/schema";
import { requireSession } from "@/lib/auth/session";
import { accountLabel } from "@/lib/dashboard/queries";
import { fold } from "./catalog";
import { MAX_IMPORT_LENGTH } from "./limits";
import { parsePlan } from "./parse";
import { addCharacterToPlan, addSlot, importPlan, linkSlot, linkSuggestions, removeSlot, setHeritageChecked, setHeritageSlot, type SlotInput, updateSlot } from "./store";

// Chaque action vérifie la session elle-même : une Server Action est un point d'entrée HTTP à part
// entière, joignable sans passer par la page qui l'affiche.

export type RosterFormState = { error?: string; saved?: string };

const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const refresh = () => revalidatePath("/characters");
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

/** Classe et métiers d'un formulaire d'emplacement ; un métier vide est ignoré. */
function readSlot(formData: FormData): SlotInput {
  const classToken = formData.get("class");
  const professions = ["profession1", "profession2"].flatMap((name) => {
    const value = id.safeParse(formData.get(name));
    return value.success ? [value.data] : [];
  });
  return { classToken: typeof classToken === "string" ? classToken : "", professions };
}

/** Importe un plan collé : compte choisi dans la liste, sinon d'après les lignes « Compte … ». */
export async function importPlanAction(_previous: RosterFormState, formData: FormData): Promise<RosterFormState> {
  await requireSession();
  const text = formData.get("plan");
  if (typeof text !== "string" || text.trim() === "") return { error: "Collez d'abord un plan." };
  if (text.length > MAX_IMPORT_LENGTH) return { error: `Plan trop long : ${MAX_IMPORT_LENGTH.toLocaleString("fr-FR")} caractères au plus.` };
  const parsed = parsePlan(text);
  if (parsed.errors.length > 0) return { error: parsed.errors.slice(0, 3).join(" ") };
  if (parsed.sections.length === 0) return { error: "Aucune ligne ne commence par une classe (« Démoniste Couture Dépeçage »)." };

  const db = getDatabase();
  const chosen = id.safeParse(formData.get("account"));
  const accounts = await db.select({ id: t.wowAccounts.id, displayName: t.wowAccounts.displayName, folderHint: t.wowAccounts.folderHint }).from(t.wowAccounts);
  const parts = new Map<number, SlotInput[]>();
  for (const section of parsed.sections) {
    let accountId: number | undefined;
    if (chosen.success) accountId = chosen.data;
    else if (section.account !== null) {
      const name = fold(section.account);
      accountId = accounts.find((account) => fold(accountLabel(account)) === name || (account.displayName !== null && fold(account.displayName) === name))?.id;
      if (accountId === undefined) return { error: `Compte « ${section.account} » introuvable : choisissez le compte dans la liste ou corrigez son nom.` };
    } else return { error: "Choisissez le compte, ou commencez le plan par une ligne « Compte Nom »." };
    parts.set(accountId, [...(parts.get(accountId) ?? []), ...section.lines.map((line) => ({ classToken: line.classToken, professions: line.professions }))]);
  }

  const result = await db.transaction((tx) =>
    importPlan(
      tx,
      [...parts].map(([accountId, slots]) => ({ accountId, slots })),
      formData.get("replace") === "1",
      new Date(),
    ),
  );
  if (!result.ok) return { error: result.error };
  refresh();
  const notes = [
    `${plural(result.added, "emplacement")} ajouté${result.added > 1 ? "s" : ""}`,
    result.removed > 0 && `${result.removed} remplacé${result.removed > 1 ? "s" : ""}`,
    parsed.ignored.length > 0 && `${plural(parsed.ignored.length, "ligne")} ignorée${parsed.ignored.length > 1 ? "s" : ""} (${parsed.ignored.slice(0, 3).join(", ")}${parsed.ignored.length > 3 ? "…" : ""})`,
  ];
  return { saved: `${notes.filter(Boolean).join(" ; ")}.` };
}

export async function addSlotAction(_previous: RosterFormState, formData: FormData): Promise<RosterFormState> {
  await requireSession();
  const accountId = id.safeParse(formData.get("account"));
  if (!accountId.success) return { error: "Compte inconnu." };
  const result = await getDatabase().transaction((tx) => addSlot(tx, accountId.data, readSlot(formData), new Date()));
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: "Emplacement ajouté." };
}

export async function updateSlotAction(_previous: RosterFormState, formData: FormData): Promise<RosterFormState> {
  await requireSession();
  const slotId = id.safeParse(formData.get("id"));
  if (!slotId.success) return { error: "Emplacement introuvable." };
  const result = await updateSlot(getDatabase(), slotId.data, readSlot(formData), new Date());
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: result.unlinked ? "Enregistré ; le personnage, d'une autre classe, a été délié." : "Enregistré." };
}

export async function removeSlotAction(formData: FormData): Promise<void> {
  await requireSession();
  const slotId = id.safeParse(formData.get("id"));
  if (!slotId.success) return;
  if (await removeSlot(getDatabase(), slotId.data)) refresh();
}

/** Lie le personnage choisi à l'emplacement ; un choix vide le délie. */
export async function linkSlotAction(_previous: RosterFormState, formData: FormData): Promise<RosterFormState> {
  await requireSession();
  const slotId = id.safeParse(formData.get("id"));
  if (!slotId.success) return { error: "Emplacement introuvable." };
  const raw = formData.get("character");
  const characterId = raw === "" || raw === null ? null : id.safeParse(raw);
  if (characterId !== null && !characterId.success) return { error: "Personnage introuvable." };
  const result = await getDatabase().transaction((tx) => linkSlot(tx, slotId.data, characterId?.data ?? null, new Date()));
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: result.name === null ? "Emplacement délié : à créer." : `${result.name} lié.` };
}

export async function linkSuggestionsAction(formData: FormData): Promise<void> {
  await requireSession();
  const accountId = id.safeParse(formData.get("account"));
  if (!accountId.success) return;
  const linked = await getDatabase().transaction((tx) => linkSuggestions(tx, accountId.data, new Date()));
  if (linked > 0) refresh();
}

export async function addCharacterToPlanAction(formData: FormData): Promise<void> {
  await requireSession();
  const characterId = id.safeParse(formData.get("character"));
  if (!characterId.success) return;
  const result = await getDatabase().transaction((tx) => addCharacterToPlan(tx, characterId.data, new Date()));
  if (result.ok) refresh();
}

export async function setHeritageSlotAction(formData: FormData): Promise<void> {
  await requireSession();
  const accountId = id.safeParse(formData.get("account"));
  const skillLine = id.safeParse(formData.get("skillLine"));
  const raw = formData.get("slot");
  const slotId = raw === "" || raw === null ? null : id.safeParse(raw);
  if (!accountId.success || !skillLine.success || (slotId !== null && !slotId.success)) return;
  const result = await setHeritageSlot(getDatabase(), accountId.data, skillLine.data, slotId?.data ?? null, new Date());
  if (result.ok) refresh();
}

export async function toggleHeritageAction(formData: FormData): Promise<void> {
  await requireSession();
  const accountId = id.safeParse(formData.get("account"));
  const skillLine = id.safeParse(formData.get("skillLine"));
  if (!accountId.success || !skillLine.success) return;
  const result = await setHeritageChecked(getDatabase(), accountId.data, skillLine.data, formData.get("checked") === "1", new Date());
  if (result.ok) refresh();
}
