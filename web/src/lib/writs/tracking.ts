import { and, count, eq, inArray, like, max } from "drizzle-orm";
import type { DatabaseOrTransaction } from "@/db/client";
import * as t from "@/db/schema";
import { periodStart, type ResetRule } from "@/lib/checklists/period";
import { MAX_ITEMS, MAX_LABEL_LENGTH } from "@/lib/checklists/store";

// Suivi du jour : une commission suivie est une tâche journalière des listes à cocher (page Listes),
// reconnue par sa clé « writ:<commission> ». Elle se coche depuis la page Commissions ou depuis Listes,
// et repart à zéro à la réinitialisation quotidienne.

export const writSourceKey = (writId: number) => `writ:${writId}`;
const SOURCE_PREFIX = "writ:";

export type WritTrack = { itemId: number; members: { characterId: number; done: boolean }[] };

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Intitulé de la tâche : « Commission : <objet> · <zone> », raccourci à la longueur permise. */
export function writTaskLabel(itemName: string, zone: string | null): string {
  const full = `Commission : ${itemName}${zone ? ` · ${zone}` : ""}`;
  if ([...full].length <= MAX_LABEL_LENGTH) return full;
  const short = `Commission : ${itemName}`;
  return [...short].length <= MAX_LABEL_LENGTH ? short : `${[...short].slice(0, MAX_LABEL_LENGTH - 1).join("")}…`;
}

/** Commissions suivies, avec pour chaque personnage la remise du jour cochée ou non. */
export async function loadWritTracking(db: DatabaseOrTransaction, now: Date, rule: ResetRule): Promise<Map<number, WritTrack>> {
  const start = periodStart("daily", now, rule);
  const items = await db
    .select({ id: t.checklistItems.id, sourceKey: t.checklistItems.sourceKey })
    .from(t.checklistItems)
    .where(and(like(t.checklistItems.sourceKey, `${SOURCE_PREFIX}%`), eq(t.checklistItems.period, "daily")));
  const tracked = new Map<number, WritTrack>();
  if (items.length === 0) return tracked;
  const ids = items.map((item) => item.id);
  const [links, checks] = await Promise.all([
    db.select().from(t.checklistItemCharacters).where(inArray(t.checklistItemCharacters.itemId, ids)),
    db
      .select({ itemId: t.checklistChecks.itemId, characterId: t.checklistChecks.characterId })
      .from(t.checklistChecks)
      .where(and(inArray(t.checklistChecks.itemId, ids), eq(t.checklistChecks.periodStart, start))),
  ]);
  const done = new Set(checks.map((check) => `${check.itemId}:${check.characterId}`));
  for (const item of items) {
    const writId = Number(item.sourceKey!.slice(SOURCE_PREFIX.length));
    if (!Number.isSafeInteger(writId)) continue;
    tracked.set(writId, {
      itemId: item.id,
      members: links
        .filter((link) => link.itemId === item.id)
        .map((link) => ({ characterId: link.characterId, done: done.has(`${item.id}:${link.characterId}`) })),
    });
  }
  return tracked;
}

/**
 * Suit des commissions pour les personnages choisis : une tâche journalière par commission, créée si
 * elle manque, sinon complétée des personnages qui n'y étaient pas. Les listes gardent leur plafond.
 */
export async function trackWrits(
  db: DatabaseOrTransaction,
  writs: readonly { writId: number; label: string }[],
  characterIds: readonly number[],
  now: Date,
): Promise<Result<{ created: number; extended: number }>> {
  const unique = [...new Set(characterIds)];
  const characters = unique.length === 0 ? [] : (await db.select({ id: t.characters.id }).from(t.characters).where(inArray(t.characters.id, unique))).map((row) => row.id);
  if (characters.length === 0) return { ok: false, error: "Choisissez au moins un personnage." };
  const wanted = [...new Map(writs.map((writ) => [writ.writId, writ])).values()];
  if (wanted.length === 0) return { ok: false, error: "Aucune commission à suivre." };

  const keys = wanted.map((writ) => writSourceKey(writ.writId));
  const existing = await db.select({ id: t.checklistItems.id, sourceKey: t.checklistItems.sourceKey }).from(t.checklistItems).where(inArray(t.checklistItems.sourceKey, keys));
  const byKey = new Map(existing.map((item) => [item.sourceKey!, item.id]));
  const missing = wanted.filter((writ) => !byKey.has(writSourceKey(writ.writId)));
  const [{ items, last }] = await db.select({ items: count(), last: max(t.checklistItems.position) }).from(t.checklistItems);
  if (items + missing.length > MAX_ITEMS) {
    return { ok: false, error: `Les listes sont limitées à ${MAX_ITEMS} tâches : ${items} déjà, ${missing.length} commissions à ajouter.` };
  }

  let position = last ?? -1;
  for (const writ of missing) {
    position += 1;
    const [item] = await db
      .insert(t.checklistItems)
      .values({ label: writ.label, period: "daily", position, sourceKey: writSourceKey(writ.writId), createdAt: now, updatedAt: now })
      .returning({ id: t.checklistItems.id });
    byKey.set(writSourceKey(writ.writId), item.id);
  }
  const itemIds = wanted.map((writ) => byKey.get(writSourceKey(writ.writId))!);
  await db
    .insert(t.checklistItemCharacters)
    .values(itemIds.flatMap((itemId) => characters.map((characterId) => ({ itemId, characterId }))))
    .onConflictDoNothing();
  return { ok: true, created: missing.length, extended: wanted.length - missing.length };
}

/** Retire du suivi toutes les commissions (leurs tâches et leurs coches). */
export async function untrackAllWrits(db: DatabaseOrTransaction): Promise<number> {
  const deleted = await db.delete(t.checklistItems).where(like(t.checklistItems.sourceKey, `${SOURCE_PREFIX}%`)).returning({ id: t.checklistItems.id });
  return deleted.length;
}
