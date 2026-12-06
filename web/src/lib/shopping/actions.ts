"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { MAX_QUANTITY, MAX_SHOPPING_ITEMS } from "./limits";
import { addShopping, clearShopping, removeShopping, setShoppingChecked, setShoppingQuantity, type ShoppingLine } from "./store";

// Chaque action vérifie la session elle-même : une Server Action est un point d'entrée HTTP à part
// entière, joignable sans passer par la page qui l'affiche.

const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export type ShoppingFormState = { error?: string; saved?: string };

const refresh = () => {
  revalidatePath("/shopping");
  revalidatePath("/writs");
};

/** Lignes « objet:quantité » d'un formulaire, au plus autant que la liste peut en tenir. */
function readLines(formData: FormData): ShoppingLine[] {
  return formData
    .getAll("line")
    .slice(0, MAX_SHOPPING_ITEMS)
    .flatMap((value) => {
      const match = typeof value === "string" ? /^(\d{1,9}):(\d{1,6})$/.exec(value) : null;
      return match ? [{ itemId: Number(match[1]), quantity: Math.min(MAX_QUANTITY, Number(match[2])) }] : [];
    });
}

/** Ajoute à la liste d'achats les lignes du formulaire (une commission, son objet ou ses composants, ou tout un plan). */
export async function addShoppingAction(_previous: ShoppingFormState, formData: FormData): Promise<ShoppingFormState> {
  await requireSession();
  const source = formData.get("source");
  const result = await getDatabase().transaction((tx) => addShopping(tx, readLines(formData), typeof source === "string" ? source : null, new Date()));
  if (!result.ok) return { error: result.error };
  refresh();
  const parts = [result.added > 0 && `${result.added} ajouté${result.added > 1 ? "s" : ""}`, result.updated > 0 && `${result.updated} déjà listé${result.updated > 1 ? "s" : ""}, quantité augmentée`];
  return { saved: `Liste d'achats : ${parts.filter(Boolean).join(", ")}.` };
}

/** Coche ou décoche un objet acheté. */
export async function toggleShoppingAction(formData: FormData): Promise<void> {
  await requireSession();
  const itemId = id.safeParse(formData.get("id"));
  if (!itemId.success) return;
  if (await setShoppingChecked(getDatabase(), itemId.data, formData.get("checked") === "1", new Date())) refresh();
}

export async function updateShoppingQuantityAction(_previous: ShoppingFormState, formData: FormData): Promise<ShoppingFormState> {
  await requireSession();
  const itemId = id.safeParse(formData.get("id"));
  const quantity = z.coerce.number().int().safeParse(formData.get("quantity"));
  if (!itemId.success || !quantity.success) return { error: "Quantité invalide." };
  const result = await setShoppingQuantity(getDatabase(), itemId.data, quantity.data, new Date());
  if (!result.ok) return { error: result.error };
  refresh();
  return { saved: "Quantité enregistrée." };
}

export async function removeShoppingAction(formData: FormData): Promise<void> {
  await requireSession();
  const itemId = id.safeParse(formData.get("id"));
  if (!itemId.success) return;
  if (await removeShopping(getDatabase(), itemId.data)) refresh();
}

/** Retire les objets achetés, ou vide toute la liste. */
export async function clearShoppingAction(formData: FormData): Promise<void> {
  await requireSession();
  await clearShopping(getDatabase(), formData.get("which") === "all" ? "all" : "checked");
  refresh();
}
