import { asc, count, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "@/db/client";
import * as t from "@/db/schema";
import { MAX_QUANTITY, MAX_SHOPPING_ITEMS, MAX_SOURCE_LENGTH } from "./limits";

// Liste d'achats : objets du jeu à acheter, avec leur quantité. Une ligne par objet : ajouter un objet
// déjà listé augmente sa quantité et le remet à acheter.

export type ShoppingLine = { itemId: number; quantity: number };
export type ShoppingItem = { id: number; itemId: number; quantity: number; source: string | null; checkedAt: Date | null; createdAt: Date };

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** À acheter d'abord, dans l'ordre d'ajout ; puis les objets achetés. */
export async function listShopping(db: DatabaseOrTransaction): Promise<ShoppingItem[]> {
  return db
    .select({
      id: t.shoppingItems.id,
      itemId: t.shoppingItems.itemId,
      quantity: t.shoppingItems.quantity,
      source: t.shoppingItems.source,
      checkedAt: t.shoppingItems.checkedAt,
      createdAt: t.shoppingItems.createdAt,
    })
    .from(t.shoppingItems)
    .orderBy(sql`${t.shoppingItems.checkedAt} is not null`, asc(t.shoppingItems.createdAt), asc(t.shoppingItems.id));
}

/** Lignes valides, une par objet (quantités additionnées), dans l'ordre de leur première apparition. */
export function mergeLines(lines: readonly ShoppingLine[]): ShoppingLine[] {
  const merged = new Map<number, number>();
  for (const { itemId, quantity } of lines) {
    if (!Number.isSafeInteger(itemId) || itemId <= 0 || !Number.isSafeInteger(quantity) || quantity <= 0) continue;
    merged.set(itemId, Math.min(MAX_QUANTITY, (merged.get(itemId) ?? 0) + quantity));
  }
  return [...merged].map(([itemId, quantity]) => ({ itemId, quantity }));
}

/**
 * Ajoute des objets : une ligne nouvelle par objet absent, la quantité augmentée (plafonnée) et la
 * coche retirée pour un objet déjà listé.
 */
export async function addShopping(db: DatabaseOrTransaction, lines: readonly ShoppingLine[], source: string | null, now: Date): Promise<Result<{ added: number; updated: number }>> {
  const merged = mergeLines(lines);
  if (merged.length === 0) return { ok: false, error: "Rien à ajouter." };
  const label = source?.trim().slice(0, MAX_SOURCE_LENGTH) || null;
  const existing = await db
    .select({ itemId: t.shoppingItems.itemId })
    .from(t.shoppingItems)
    .where(inArray(t.shoppingItems.itemId, merged.map((line) => line.itemId)));
  const known = new Set(existing.map((row) => row.itemId));
  const fresh = merged.filter((line) => !known.has(line.itemId)).length;
  const [{ total }] = await db.select({ total: count() }).from(t.shoppingItems);
  if (total + fresh > MAX_SHOPPING_ITEMS) return { ok: false, error: `La liste est pleine : ${MAX_SHOPPING_ITEMS} objets au plus.` };
  await db
    .insert(t.shoppingItems)
    .values(merged.map((line) => ({ itemId: line.itemId, quantity: line.quantity, source: label, createdAt: now, updatedAt: now })))
    .onConflictDoUpdate({
      target: t.shoppingItems.itemId,
      set: {
        quantity: sql`least(${MAX_QUANTITY}, ${t.shoppingItems.quantity} + excluded.quantity)`,
        source: sql`coalesce(excluded.source, ${t.shoppingItems.source})`,
        checkedAt: null,
        updatedAt: now,
      },
    });
  return { ok: true, added: fresh, updated: merged.length - fresh };
}

export async function setShoppingChecked(db: DatabaseOrTransaction, id: number, checked: boolean, now: Date): Promise<boolean> {
  const updated = await db
    .update(t.shoppingItems)
    .set({ checkedAt: checked ? now : null, updatedAt: now })
    .where(eq(t.shoppingItems.id, id))
    .returning({ id: t.shoppingItems.id });
  return updated.length > 0;
}

export async function setShoppingQuantity(db: DatabaseOrTransaction, id: number, quantity: number, now: Date): Promise<Result> {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) return { ok: false, error: `Quantité de 1 à ${MAX_QUANTITY.toLocaleString("fr-FR")}.` };
  const updated = await db.update(t.shoppingItems).set({ quantity, updatedAt: now }).where(eq(t.shoppingItems.id, id)).returning({ id: t.shoppingItems.id });
  return updated.length > 0 ? { ok: true } : { ok: false, error: "Objet absent de la liste." };
}

export async function removeShopping(db: DatabaseOrTransaction, id: number): Promise<boolean> {
  const deleted = await db.delete(t.shoppingItems).where(eq(t.shoppingItems.id, id)).returning({ id: t.shoppingItems.id });
  return deleted.length > 0;
}

/** Vide la liste : les objets achetés seulement, ou tout. Rend le nombre de lignes retirées. */
export async function clearShopping(db: DatabaseOrTransaction, which: "checked" | "all"): Promise<number> {
  const deleted = await db
    .delete(t.shoppingItems)
    .where(which === "checked" ? isNotNull(t.shoppingItems.checkedAt) : undefined)
    .returning({ id: t.shoppingItems.id });
  return deleted.length;
}
