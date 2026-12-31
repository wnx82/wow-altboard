import { gte, isNotNull, and } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as t from "@/db/schema";
import { formatDuration, MAX_LEVEL } from "@/lib/wow/format";
import type { Rest } from "@/lib/wow/rest";

// Temps de jeu qui reste jusqu'au niveau maximum, estimé sur le rythme déjà mesuré par Allemano Ledger,
// tous personnages confondus. Calcul pur, sauf loadPace.
//
// Un niveau demande un nombre à peu près fixe de monstres de ce niveau : l'expérience d'un niveau de
// WoW Classic vaut (8 × niveau + supplément) × (45 + 5 × niveau), et un monstre du même niveau rapporte
// 45 + 5 × niveau. Vérifié sur des fichiers de WoW Forever le 2026-12-23, des niveaux 1 à 60 (400, 3 600,
// 10 100, 47 400 et 217 400 points). Les temps mesurés suivent cet effort : 80 s environ par monstre, du
// niveau 12 au niveau 47. La médiane écarte les niveaux passés à attendre ou à se faire aider.

/** Monstres de son niveau à tuer pour passer un niveau. */
export function levelEffort(level: number): number {
  const extra = level <= 28 ? 0 : level === 29 ? 1 : level === 30 ? 3 : level === 31 ? 6 : 5 * (level - 30);
  return 8 * level + extra;
}

/** Les premiers niveaux, bien plus rapides, fausseraient le rythme sans peser dans le temps restant. */
export const PACE_MIN_LEVEL = 10;
/** En dessous, pas de rythme : une ou deux mesures ne disent rien. */
export const PACE_MIN_SAMPLES = 3;

export type Pace = {
  /** Secondes de jeu par unité d'effort. */
  secondsPerEffort: number;
  /** Niveaux mesurés dont il est tiré. */
  samples: number;
};

/** Rythme médian des niveaux mesurés ; null s'il y en a trop peu. */
export function buildPace(rows: readonly { level: number; playedSeconds: number | null }[]): Pace | null {
  const rates = rows
    .filter((row) => row.level >= PACE_MIN_LEVEL && row.level < MAX_LEVEL && row.playedSeconds !== null && row.playedSeconds > 0)
    .map((row) => row.playedSeconds! / levelEffort(row.level))
    .sort((a, b) => a - b);
  if (rates.length < PACE_MIN_SAMPLES) return null;
  const middle = Math.floor(rates.length / 2);
  const median = rates.length % 2 === 1 ? rates[middle] : (rates[middle - 1] + rates[middle]) / 2;
  return { secondsPerEffort: median, samples: rates.length };
}

export type TimeToMax = {
  /** Temps de jeu restant, sans compter le repos. */
  seconds: number;
  /** Au mieux, ce que le repos actuel épargne ; 0 sans repos. */
  restSavesSeconds: number;
  /** Niveaux à gagner. */
  levels: number;
};

/**
 * Null au niveau maximum, sans niveau connu ou sans rythme. Le repos double l'expérience des monstres
 * jusqu'à son épuisement : 150 % de repos en donnent 75 % de plus. Les quêtes n'en profitent pas, d'où
 * « au mieux ».
 */
export function timeToMax(character: { level: number | null; xp: number | null; xpMax: number | null }, pace: Pace | null, rest: Rest | null): TimeToMax | null {
  const { level, xp, xpMax } = character;
  if (pace === null || level === null || level < 1 || level >= MAX_LEVEL) return null;
  const done = xp !== null && xpMax !== null && xpMax > 0 ? Math.max(0, Math.min(1, xp / xpMax)) : 0;
  let effort = levelEffort(level) * (1 - done);
  for (let next = level + 1; next < MAX_LEVEL; next++) effort += levelEffort(next);
  const saved = Math.min(effort, ((rest?.percent ?? 0) / 200) * levelEffort(level));
  return { seconds: Math.round(effort * pace.secondsPerEffort), restSavesSeconds: Math.round(saved * pace.secondsPerEffort), levels: MAX_LEVEL - level };
}

const HOUR = 3600;

/** « ≈ 84 h » : heures de jeu entières, jamais des jours, qu'on lirait comme des jours de calendrier. */
export function formatPlayHours(seconds: number): string {
  if (seconds < HOUR) return `≈ ${formatDuration(Math.max(60, seconds))}`;
  return `≈ ${new Intl.NumberFormat("fr-FR").format(Math.round(seconds / HOUR))} h`;
}

/** D'où vient l'estimation, pour une précision ou une infobulle. */
export function timeToMaxDetail(time: TimeToMax, pace: Pace): string {
  const saved = time.restSavesSeconds >= 60 ? ` Le repos en épargne au mieux ${formatDuration(time.restSavesSeconds)}.` : "";
  return `Temps de jeu, au rythme de ${pace.samples} niveaux mesurés.${saved}`;
}

/** Rythme de tous les personnages du site. */
export async function loadPace(db: Database): Promise<Pace | null> {
  return buildPace(
    await db
      .select({ level: t.characterLevelTimes.level, playedSeconds: t.characterLevelTimes.playedSeconds })
      .from(t.characterLevelTimes)
      .where(and(isNotNull(t.characterLevelTimes.playedSeconds), gte(t.characterLevelTimes.level, PACE_MIN_LEVEL))),
  );
}
