import { formatInteger, MAX_LEVEL } from "./format";

// Repos d'un personnage, en part du niveau en cours, comme la barre du jeu et l'addon. Calcul pur.
//
// L'addon ne relève l'expérience reposée que du personnage connecté ; elle continue de monter hors
// jeu. Règles de WoW Classic : 5 % du niveau par 8 heures dans une auberge ou une capitale, quatre
// fois moins vite ailleurs, plafond de 150 %. Vérifié sur des fichiers de WoW Forever le 2026-12-23 :
// le plafond (5 400 pour un niveau de 3 600) et le gain en capitale (126 XP en 7 249 s pour un niveau
// de 10 100, contre 127 attendus). Le gain hors auberge n'a pas pu l'être.

export const REST_CAP = 150;
const PERCENT_PER_HOUR = 5 / 8;
const OUTSIDE_FACTOR = 1 / 4;

/** Capitales, en français et en anglais, sous la forme que rend zoneKey : on s'y repose partout. */
const CAPITALS = new Set([
  "hurlevent",
  "cite de stormwind",
  "stormwind",
  "stormwind city",
  "forgefer",
  "cite d'ironforge",
  "ironforge",
  "city of ironforge",
  "darnassus",
  "orgrimmar",
  "les pitons du tonnerre",
  "thunder bluff",
  "fossoyeuse",
  "undercity",
]);

const zoneKey = (zone: string) =>
  zone
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("’", "'")
    .replaceAll("-", " ")
    .trim();

export type RestSource = { level: number | null; xpMax: number | null; restedXp: number | null; zone: string | null; sourceLastSeenAt: string | Date };

/** Pourcentages du niveau en cours, de 0 à 150. */
export type Rest = {
  /** À la dernière donnée connue de l'addon. */
  recorded: number;
  /** Maintenant, comme si le personnage dormait dans une auberge ou une capitale. */
  percent: number;
  /** Le même repos en points d'expérience, l'unité de l'addon. */
  xp: number;
  /** Vrai quand `percent` serait plus bas hors d'une auberge, et que rien ne dit que le personnage y est. */
  assumed: boolean;
};

/**
 * L'addon ne dit pas si le personnage dort dans une auberge : on le suppose toujours (choix du
 * propriétaire du site, qui s'y déconnecte). Null au niveau maximum, qui ne gagne plus d'expérience, ou
 * sans expérience connue.
 */
export function estimateRest(source: RestSource, now: Date): Rest | null {
  if (source.level === null || source.level >= MAX_LEVEL || !source.xpMax) return null;
  // Sans repos, le jeu ne donne aucune valeur : l'addon n'écrit alors pas le champ.
  const recorded = Math.min(REST_CAP, ((source.restedXp ?? 0) / source.xpMax) * 100);
  const hours = Math.max(0, now.getTime() - new Date(source.sourceLastSeenAt).getTime()) / 3_600_000;
  const after = (rate: number) => Math.min(REST_CAP, recorded + hours * rate);
  const inside = after(PERCENT_PER_HOUR);
  const percent = Math.round(inside);
  const capital = source.zone !== null && CAPITALS.has(zoneKey(source.zone));
  return {
    recorded: Math.round(recorded),
    percent,
    xp: Math.round((inside / 100) * source.xpMax),
    assumed: !capital && Math.round(after(PERCENT_PER_HOUR * OUTSIDE_FACTOR)) !== percent,
  };
}

/** « 38 % ». */
export const formatRestPercent = (rest: Rest) => `${rest.percent} %`;

/** « ≈ 6 800 XP » ; exact une fois le maximum atteint. Null sans repos. */
export function formatRestXp(rest: Rest): string | null {
  if (rest.xp === 0) return null;
  if (rest.percent >= REST_CAP) return `${formatInteger(rest.xp)} XP`;
  const step = rest.xp >= 1_000 ? 100 : 10;
  return `≈ ${formatInteger(Math.max(step, Math.round(rest.xp / step) * step))} XP`;
}

/** « 38 % · ≈ 6 800 XP ». */
export const formatRest = (rest: Rest) => [formatRestPercent(rest), formatRestXp(rest)].filter(Boolean).join(" · ");

/** D'où vient le chiffre, pour une infobulle ou une précision. */
export function restDetail(rest: Rest): string {
  if (rest.recorded >= REST_CAP) return "Maximum atteint (150 % du niveau).";
  const recorded = `${rest.recorded} % à la dernière connexion.`;
  const inn = rest.assumed ? ", en supposant une auberge" : "";
  if (rest.percent >= REST_CAP) return `${recorded} Maximum atteint depuis (150 % du niveau)${inn}.`;
  return rest.percent === rest.recorded ? recorded : `${recorded} Estimé depuis${inn}.`;
}
