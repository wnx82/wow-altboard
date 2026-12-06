import { eq } from "drizzle-orm";
import type { DatabaseOrTransaction } from "@/db/client";
import { appSettings } from "@/db/schema";
import type { BoardGroup, CooldownRow } from "./board";

// Cooldowns suivis : ceux que la page Comptes et l'accueil mettent en avant, et les seuls que les
// notifications « bientôt », « disponible » et « inutilisé » annoncent (le résumé du matin les couvre
// tous). Désignés par sort, identifiant stable quel que soit le regroupement de Craft Tracker ou la
// langue du client ; un cooldown d'objet (tamis à sel) sous l'opposé de l'objet, comme en base.

/** Étoffe lunaire (couture) et transmutation d'arcanite (alchimie). */
export const DEFAULT_WATCHED_SPELLS: readonly number[] = [18560, 17187];
/** Libellés des cooldowns suivis par défaut, tant qu'aucun relevé ni aucune recette ne les nomme. */
const FALLBACK_LABELS: Readonly<Record<number, string>> = { 18560: "Étoffe lunaire", 17187: "Barre d'arcanite" };

export const DEFAULT_NOTICE_MINUTES = 60;
/** Délais de rappel proposés, en minutes ; la base accepte de 5 à 1 440. */
export const NOTICE_MINUTE_CHOICES = [15, 30, 60, 120, 180, 360, 720] as const;
const MIN_NOTICE_MINUTES = 5;
const MAX_NOTICE_MINUTES = 1_440;
/** Cooldowns suivis, au plus : une liste plus longue n'est plus une mise en avant. */
export const MAX_WATCHED_SPELLS = 100;

export type WatchedCooldowns = {
  spells: number[];
  /** Rappel avant la fin d'une recharge suivie (notification « bientôt disponible »). */
  noticeMinutes: number;
};

export async function readWatchedCooldowns(db: DatabaseOrTransaction): Promise<WatchedCooldowns> {
  const [row] = await db
    .select({ spells: appSettings.watchedCooldownSpells, minutes: appSettings.cooldownNoticeMinutes })
    .from(appSettings)
    .where(eq(appSettings.id, 1));
  return {
    // Null : la liste par défaut ; une liste enregistrée, même vide, est gardée telle quelle.
    spells: row?.spells == null ? [...DEFAULT_WATCHED_SPELLS] : row.spells.filter((spell) => Number.isSafeInteger(spell) && spell !== 0),
    noticeMinutes: row?.minutes ?? DEFAULT_NOTICE_MINUTES,
  };
}

export async function writeWatchedCooldowns(db: DatabaseOrTransaction, values: WatchedCooldowns, now: Date): Promise<void> {
  const set = { watchedCooldownSpells: values.spells, cooldownNoticeMinutes: values.noticeMinutes, updatedAt: now };
  await db
    .insert(appSettings)
    .values({ id: 1, ...set })
    .onConflictDoUpdate({ target: appSettings.id, set });
}

/** Sorts cochés : entiers non nuls, sans doublon, triés ; au plus MAX_WATCHED_SPELLS. */
export function parseWatchedSpells(values: readonly unknown[]): number[] {
  const spells = new Set<number>();
  for (const value of values) {
    if (typeof value !== "string" || !/^-?\d{1,9}$/.test(value.trim())) continue;
    const spell = Number(value.trim());
    if (spell !== 0) spells.add(spell);
  }
  return [...spells].sort((a, b) => a - b).slice(0, MAX_WATCHED_SPELLS);
}

export function parseNoticeMinutes(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const value = raw.trim();
  if (value === "") return { ok: true, value: DEFAULT_NOTICE_MINUTES };
  const minutes = Number(value);
  if (!/^\d{1,4}$/.test(value) || minutes < MIN_NOTICE_MINUTES || minutes > MAX_NOTICE_MINUTES) {
    return { ok: false, error: `Délai de rappel invalide : de ${MIN_NOTICE_MINUTES} minutes à ${MAX_NOTICE_MINUTES / 60} heures.` };
  }
  return { ok: true, value: minutes };
}

/** Ligne d'un cooldown suivi : l'un de ses sorts, lancé ou connu du personnage, est suivi. */
export const isWatched = (row: Pick<CooldownRow, "spells">, watched: ReadonlySet<number>) => row.spells.some((spell) => watched.has(spell));

/** Nom d'un sort suivi : celui de sa recette (l'objet produit), sinon du cooldown, sinon un repli. */
export function watchedLabels(groups: readonly BoardGroup[]): Map<number, string> {
  const labels = new Map<number, string>(Object.entries(FALLBACK_LABELS).map(([spell, label]) => [Number(spell), label]));
  for (const group of groups) for (const recipe of group.recipes) labels.set(recipe.spellId, recipe.label);
  return labels;
}

export type WatchedEntry = {
  spellId: number;
  label: string;
  iconUrl: string | null;
  /** Personnages qui ont ce cooldown : un par personnage, les plus proches de la disponibilité d'abord. */
  rows: CooldownRow[];
};

/**
 * Un bloc par sort suivi, dans l'ordre de la liste. Un sort suivi sans aucun personnage reste présent
 * (« aucun personnage relevé ») : la mise en avant dit aussi ce qui manque.
 */
export function watchedEntries(rows: readonly CooldownRow[], groups: readonly BoardGroup[], spells: readonly number[]): WatchedEntry[] {
  const labels = watchedLabels(groups);
  return spells.map((spellId) => {
    const matching = rows.filter((row) => row.spells.includes(spellId));
    return {
      spellId,
      label: labels.get(spellId) ?? `Sort ${spellId}`,
      iconUrl: matching.find((row) => row.spellId === spellId)?.iconUrl ?? matching[0]?.iconUrl ?? null,
      rows: matching,
    };
  });
}

/** Cooldowns suivis d'un personnage : le libellé du premier sort suivi de chaque ligne. */
export function watchedOf(
  rows: readonly CooldownRow[],
  characterId: number,
  spells: readonly number[],
  labels: ReadonlyMap<number, string>,
): { row: CooldownRow; label: string }[] {
  const watched = new Set(spells);
  return rows
    .filter((row) => row.characterId === characterId && isWatched(row, watched))
    .map((row) => {
      const spell = spells.find((candidate) => row.spells.includes(candidate))!;
      return { row, label: labels.get(spell) ?? row.groupLabel };
    });
}
