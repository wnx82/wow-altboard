import { and, asc, count, eq, inArray, max, ne } from "drizzle-orm";
import type { DatabaseOrTransaction } from "@/db/client";
import * as t from "@/db/schema";
import { accountLabel } from "@/lib/dashboard/queries";
import { isHeritageProfession, isRosterClass, isRosterProfession } from "./catalog";
import { MAX_SLOTS_PER_ACCOUNT } from "./limits";
import { type RosterAccountRecord, type RosterCharacterRecord, type RosterHeritageRecord, type RosterSlotRecord, suggestLinks } from "./view";

// Écritures du plan des personnages. Chaque fonction valide ce qu'elle reçoit : les actions du
// navigateur peuvent envoyer n'importe quoi.

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export type SlotInput = { classToken: string; professions: number[] };

const professionsOf = (row: { profession1: number | null; profession2: number | null }) =>
  [row.profession1, row.profession2].filter((skillLine): skillLine is number => skillLine !== null);

/** Comptes, avec le libellé affiché partout ailleurs. */
export async function listRosterAccounts(db: DatabaseOrTransaction): Promise<RosterAccountRecord[]> {
  const rows = await db
    .select({ id: t.wowAccounts.id, displayName: t.wowAccounts.displayName, folderHint: t.wowAccounts.folderHint, featured: t.wowAccounts.featured })
    .from(t.wowAccounts)
    .orderBy(asc(t.wowAccounts.id));
  return rows.map((row) => ({ id: row.id, label: accountLabel(row), featured: row.featured }));
}

export async function listRosterSlots(db: DatabaseOrTransaction): Promise<RosterSlotRecord[]> {
  const rows = await db.select().from(t.rosterSlots).orderBy(asc(t.rosterSlots.accountId), asc(t.rosterSlots.position), asc(t.rosterSlots.id));
  return rows.map((row) => ({ id: row.id, accountId: row.accountId, position: row.position, classToken: row.class, professions: professionsOf(row), characterId: row.characterId }));
}

export async function listRosterHeritage(db: DatabaseOrTransaction): Promise<RosterHeritageRecord[]> {
  return db
    .select({ accountId: t.rosterHeritage.accountId, skillLine: t.rosterHeritage.skillLine, slotId: t.rosterHeritage.slotId, checkedAt: t.rosterHeritage.checkedAt })
    .from(t.rosterHeritage);
}

/** Classe connue, un ou deux métiers du plan distincts (aucun accepté). */
export function validateSlot(input: SlotInput): string | null {
  if (!isRosterClass(input.classToken)) return "Classe inconnue.";
  if (input.professions.length > 2) return "Deux métiers au plus.";
  if (input.professions.some((skillLine) => !isRosterProfession(skillLine))) return "Métier inconnu.";
  if (new Set(input.professions).size !== input.professions.length) return "Deux fois le même métier.";
  return null;
}

const slotValues = (input: SlotInput) => ({ class: input.classToken, profession1: input.professions[0] ?? null, profession2: input.professions[1] ?? null });

async function accountExists(db: DatabaseOrTransaction, accountId: number): Promise<boolean> {
  const [account] = await db.select({ id: t.wowAccounts.id }).from(t.wowAccounts).where(eq(t.wowAccounts.id, accountId));
  return account !== undefined;
}

async function nextPosition(db: DatabaseOrTransaction, accountId: number): Promise<{ position: number; slots: number }> {
  const [row] = await db
    .select({ last: max(t.rosterSlots.position), slots: count() })
    .from(t.rosterSlots)
    .where(eq(t.rosterSlots.accountId, accountId));
  return { position: row.last === null ? 0 : row.last + 1, slots: row.slots };
}

/**
 * Ajoute les emplacements d'un plan collé, compte par compte, à la suite de ceux qui existent ; ou
 * remplace le plan de ces comptes (les liens et les choix d'héritage de leurs emplacements partent avec).
 */
export async function importPlan(
  db: DatabaseOrTransaction,
  parts: readonly { accountId: number; slots: readonly SlotInput[] }[],
  replace: boolean,
  now: Date,
): Promise<Result<{ added: number; removed: number }>> {
  let added = 0;
  let removed = 0;
  for (const part of parts) {
    if (!(await accountExists(db, part.accountId))) return { ok: false, error: "Compte inconnu." };
    for (const slot of part.slots) {
      const invalid = validateSlot(slot);
      if (invalid) return { ok: false, error: invalid };
    }
    if (replace) {
      const deleted = await db.delete(t.rosterSlots).where(eq(t.rosterSlots.accountId, part.accountId)).returning({ id: t.rosterSlots.id });
      removed += deleted.length;
    }
    const { position, slots } = await nextPosition(db, part.accountId);
    if (slots + part.slots.length > MAX_SLOTS_PER_ACCOUNT) return { ok: false, error: `${MAX_SLOTS_PER_ACCOUNT} emplacements au plus par compte.` };
    if (part.slots.length === 0) continue;
    await db
      .insert(t.rosterSlots)
      .values(part.slots.map((slot, index) => ({ accountId: part.accountId, position: position + index, ...slotValues(slot), createdAt: now, updatedAt: now })));
    added += part.slots.length;
  }
  return { ok: true, added, removed };
}

export async function addSlot(db: DatabaseOrTransaction, accountId: number, input: SlotInput, now: Date): Promise<Result<{ id: number }>> {
  const invalid = validateSlot(input);
  if (invalid) return { ok: false, error: invalid };
  if (!(await accountExists(db, accountId))) return { ok: false, error: "Compte inconnu." };
  const { position, slots } = await nextPosition(db, accountId);
  if (slots >= MAX_SLOTS_PER_ACCOUNT) return { ok: false, error: `${MAX_SLOTS_PER_ACCOUNT} emplacements au plus par compte.` };
  const [row] = await db
    .insert(t.rosterSlots)
    .values({ accountId, position, ...slotValues(input), createdAt: now, updatedAt: now })
    .returning({ id: t.rosterSlots.id });
  return { ok: true, id: row.id };
}

/** Change la classe ou les métiers d'un emplacement. Un personnage d'une autre classe en est délié. */
export async function updateSlot(db: DatabaseOrTransaction, slotId: number, input: SlotInput, now: Date): Promise<Result<{ unlinked: boolean }>> {
  const invalid = validateSlot(input);
  if (invalid) return { ok: false, error: invalid };
  const [slot] = await db
    .select({ characterId: t.rosterSlots.characterId, characterClass: t.characters.class })
    .from(t.rosterSlots)
    .leftJoin(t.characters, eq(t.characters.id, t.rosterSlots.characterId))
    .where(eq(t.rosterSlots.id, slotId));
  if (!slot) return { ok: false, error: "Emplacement introuvable." };
  const unlinked = slot.characterId !== null && slot.characterClass !== input.classToken;
  await db
    .update(t.rosterSlots)
    .set({ ...slotValues(input), ...(unlinked ? { characterId: null } : {}), updatedAt: now })
    .where(eq(t.rosterSlots.id, slotId));
  return { ok: true, unlinked };
}

export async function removeSlot(db: DatabaseOrTransaction, slotId: number): Promise<boolean> {
  const deleted = await db.delete(t.rosterSlots).where(eq(t.rosterSlots.id, slotId)).returning({ id: t.rosterSlots.id });
  return deleted.length > 0;
}

/**
 * Lie un personnage à un emplacement, ou l'en délie (characterId null). Le personnage doit être du
 * même compte et de la classe prévue ; lié ailleurs, il change d'emplacement.
 */
export async function linkSlot(db: DatabaseOrTransaction, slotId: number, characterId: number | null, now: Date): Promise<Result<{ name: string | null }>> {
  const [slot] = await db.select({ accountId: t.rosterSlots.accountId, classToken: t.rosterSlots.class }).from(t.rosterSlots).where(eq(t.rosterSlots.id, slotId));
  if (!slot) return { ok: false, error: "Emplacement introuvable." };
  if (characterId === null) {
    await db.update(t.rosterSlots).set({ characterId: null, updatedAt: now }).where(eq(t.rosterSlots.id, slotId));
    return { ok: true, name: null };
  }
  const [character] = await db
    .select({ name: t.characters.name, accountId: t.characters.accountId, classToken: t.characters.class })
    .from(t.characters)
    .where(eq(t.characters.id, characterId));
  if (!character || character.accountId !== slot.accountId) return { ok: false, error: "Ce personnage n'est pas sur ce compte." };
  if (character.classToken !== slot.classToken) return { ok: false, error: "Ce personnage n'est pas de la classe prévue." };
  await db
    .update(t.rosterSlots)
    .set({ characterId: null, updatedAt: now })
    .where(and(eq(t.rosterSlots.characterId, characterId), ne(t.rosterSlots.id, slotId)));
  await db.update(t.rosterSlots).set({ characterId, updatedAt: now }).where(eq(t.rosterSlots.id, slotId));
  return { ok: true, name: character.name };
}

/** Personnages d'un compte, avec leurs métiers, tels que suggestLinks les attend. */
async function accountCharacters(db: DatabaseOrTransaction, accountId: number): Promise<RosterCharacterRecord[]> {
  const rows = await db
    .select({ id: t.characters.id, name: t.characters.name, class: t.characters.class, level: t.characters.level, hidden: t.characters.hidden })
    .from(t.characters)
    .where(eq(t.characters.accountId, accountId));
  if (rows.length === 0) return [];
  const professions = await db
    .select({ characterId: t.characterProfessions.characterId, skillLine: t.characterProfessions.skillLine })
    .from(t.characterProfessions)
    .where(
      inArray(
        t.characterProfessions.characterId,
        rows.map((row) => row.id),
      ),
    );
  return rows.map((row) => ({
    ...row,
    realm: "",
    accountId,
    professions: professions
      .filter((profession) => profession.characterId === row.id)
      .map((profession) => ({ skillLine: profession.skillLine, name: "", rank: null, maxRank: null, isPrimary: true })),
  }));
}

/** Lie d'un coup les personnages proposés aux emplacements à créer d'un compte. */
export async function linkSuggestions(db: DatabaseOrTransaction, accountId: number, now: Date): Promise<number> {
  const slots = (await listRosterSlots(db)).filter((slot) => slot.accountId === accountId);
  const suggestions = suggestLinks(slots, await accountCharacters(db, accountId));
  for (const [slotId, characterId] of suggestions) {
    await db.update(t.rosterSlots).set({ characterId, updatedAt: now }).where(eq(t.rosterSlots.id, slotId));
  }
  return suggestions.size;
}

/** Ajoute au plan un personnage hors plan : sa classe, ses deux premiers métiers principaux, lié. */
export async function addCharacterToPlan(db: DatabaseOrTransaction, characterId: number, now: Date): Promise<Result<{ name: string }>> {
  const [character] = await db
    .select({ name: t.characters.name, accountId: t.characters.accountId, classToken: t.characters.class })
    .from(t.characters)
    .where(eq(t.characters.id, characterId));
  if (!character) return { ok: false, error: "Personnage introuvable." };
  if (!character.classToken || !isRosterClass(character.classToken)) return { ok: false, error: "Classe du personnage inconnue." };
  const [already] = await db.select({ id: t.rosterSlots.id }).from(t.rosterSlots).where(eq(t.rosterSlots.characterId, characterId));
  if (already) return { ok: false, error: "Ce personnage est déjà dans le plan." };
  const professions = await db
    .select({ skillLine: t.characterProfessions.skillLine })
    .from(t.characterProfessions)
    .where(and(eq(t.characterProfessions.characterId, characterId), eq(t.characterProfessions.isPrimary, true)))
    .orderBy(asc(t.characterProfessions.position), asc(t.characterProfessions.skillLine));
  const planned = professions.map((profession) => profession.skillLine).filter(isRosterProfession).slice(0, 2);
  const added = await addSlot(db, character.accountId, { classToken: character.classToken, professions: planned }, now);
  if (!added.ok) return added;
  await db.update(t.rosterSlots).set({ characterId }).where(eq(t.rosterSlots.id, added.id));
  return { ok: true, name: character.name };
}

async function heritageTarget(db: DatabaseOrTransaction, accountId: number, skillLine: number): Promise<string | null> {
  if (!isHeritageProfession(skillLine)) return "Métier sans point d'héritage.";
  if (!(await accountExists(db, accountId))) return "Compte inconnu.";
  return null;
}

/** Désigne l'emplacement qui portera un métier à 150 ; null revient au premier du plan. */
export async function setHeritageSlot(db: DatabaseOrTransaction, accountId: number, skillLine: number, slotId: number | null, now: Date): Promise<Result> {
  const invalid = await heritageTarget(db, accountId, skillLine);
  if (invalid) return { ok: false, error: invalid };
  if (slotId !== null) {
    const [slot] = await db
      .select({ accountId: t.rosterSlots.accountId, profession1: t.rosterSlots.profession1, profession2: t.rosterSlots.profession2 })
      .from(t.rosterSlots)
      .where(eq(t.rosterSlots.id, slotId));
    if (!slot || slot.accountId !== accountId) return { ok: false, error: "Emplacement introuvable sur ce compte." };
    if (!professionsOf(slot).includes(skillLine)) return { ok: false, error: "Cet emplacement ne prévoit pas ce métier." };
  }
  await db
    .insert(t.rosterHeritage)
    .values({ accountId, skillLine, slotId, updatedAt: now })
    .onConflictDoUpdate({ target: [t.rosterHeritage.accountId, t.rosterHeritage.skillLine], set: { slotId, updatedAt: now } });
  return { ok: true };
}

/** Coche ou décoche à la main le palier 150 d'un métier du compte. */
export async function setHeritageChecked(db: DatabaseOrTransaction, accountId: number, skillLine: number, checked: boolean, now: Date): Promise<Result> {
  const invalid = await heritageTarget(db, accountId, skillLine);
  if (invalid) return { ok: false, error: invalid };
  const checkedAt = checked ? now : null;
  await db
    .insert(t.rosterHeritage)
    .values({ accountId, skillLine, checkedAt, updatedAt: now })
    .onConflictDoUpdate({ target: [t.rosterHeritage.accountId, t.rosterHeritage.skillLine], set: { checkedAt, updatedAt: now } });
  return { ok: true };
}
