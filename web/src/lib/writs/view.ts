import { param, textMatches, textParam, type SearchParams, type TextFilter } from "@/lib/dashboard/roster-filter";
import { compareByCost, PROFESSION_LABELS, TIER_ORDER, type WritRow } from "./analysis";
import { TURN_INS, WRITS, ZONE_NAMES } from "./data";
import type { WritProfession, WritTier } from "./types";

// Filtres et tri du tableau des commissions, lus dans l'adresse. Pur, sans base.

export const WRIT_SORTS = { cost: "Coût par 100 réputation", net: "Ce que ça rapporte", tier: "Rang", zone: "Zone de remise" } as const;
export type WritSort = keyof typeof WRIT_SORTS;

/** Regroupement du tableau : par zone de remise (par défaut) ou une seule liste. */
export const WRIT_GROUPS = { zone: "Par zone de remise", none: "Une seule liste" } as const;
export type WritGrouping = keyof typeof WRIT_GROUPS;

export const zoneLabel = (zone: number) => ZONE_NAMES[zone] ?? `Zone ${zone}`;

/**
 * Couleur de chaque zone de remise, la même partout sur la page (tableau, plan du jour) : douze teintes
 * données dans l'ordre alphabétique des zones. Deux zones éloignées dans cet ordre peuvent partager une
 * teinte : le nom de la zone reste toujours écrit à côté.
 */
export const ZONE_TONE_COUNT = 12;
const TONE_ZONES = [...new Set(WRITS.flatMap((writ) => (writ.turnIn && TURN_INS[writ.turnIn] ? [TURN_INS[writ.turnIn].zone] : [])))].sort((a, b) =>
  zoneLabel(a).localeCompare(zoneLabel(b), "fr"),
);
export function zoneTone(zone: number | null | undefined): number | null {
  const index = zone == null ? -1 : TONE_ZONES.indexOf(zone);
  return index < 0 ? null : index % ZONE_TONE_COUNT;
}

export type WritFilter = {
  tier: WritTier | null;
  profession: WritProfession | null;
  /** Seulement les objets qu'un de vos personnages sait fabriquer. */
  craftable: boolean;
  zone: number | null;
  /** Commission ou objet demandé, par son nom. */
  text: TextFilter;
  sort: WritSort;
  group: WritGrouping;
  /** Maison NaowhForever choisie ; null pour la plus récemment scannée. */
  house: number | null;
  /** Réputation voulue pour le plan du jour ; null pour celle qui manque au palier suivant. */
  goal: number | null;
};

/** Réputation voulue la plus grande : tout le chemin de Neutre à Exalté. */
export const MAX_GOAL = 42_000;

export function readWritFilter(params: SearchParams): WritFilter {
  const tier = param(params, "tier");
  const profession = param(params, "prof");
  const zone = Number(param(params, "zone"));
  const sort = param(params, "sort");
  const house = Number(param(params, "house"));
  const goal = Number(param(params, "rep"));
  return {
    tier: (TIER_ORDER as readonly string[]).includes(tier) ? (tier as WritTier) : null,
    profession: Object.hasOwn(PROFESSION_LABELS, profession) ? (profession as WritProfession) : null,
    craftable: param(params, "craft") === "1",
    zone: Number.isInteger(zone) && Object.hasOwn(ZONE_NAMES, zone) ? zone : null,
    text: textParam(params, "q"),
    sort: Object.hasOwn(WRIT_SORTS, sort) ? (sort as WritSort) : "cost",
    group: param(params, "group") === "none" ? "none" : "zone",
    house: Number.isSafeInteger(house) && house > 0 ? house : null,
    goal: Number.isSafeInteger(goal) && goal > 0 ? Math.min(goal, MAX_GOAL) : null,
  };
}

export const writFilterActive = (filter: WritFilter) =>
  filter.tier !== null ||
  filter.profession !== null ||
  filter.craftable ||
  filter.zone !== null ||
  filter.text.needle !== "" ||
  filter.sort !== "cost" ||
  filter.group !== "zone";

export function filterWritRows(rows: readonly WritRow[], filter: WritFilter, nameOf: (itemId: number) => string): WritRow[] {
  return rows.filter(
    (row) =>
      (filter.tier === null || row.writ.tier === filter.tier) &&
      (filter.profession === null || row.writ.professions.includes(filter.profession)) &&
      (!filter.craftable || row.craft !== null) &&
      (filter.zone === null || row.turnIn?.zone === filter.zone) &&
      (textMatches(nameOf(row.writ.item), filter.text) || textMatches(nameOf(row.writ.id), filter.text)),
  );
}

export function sortWritRows(rows: readonly WritRow[], sort: WritSort, zoneName: (zone: number) => string): WritRow[] {
  const list = [...rows];
  if (sort === "cost") return list.sort(compareByCost);
  if (sort === "net") {
    return list.sort((a, b) => (a.net === null ? (b.net === null ? compareByCost(a, b) : 1) : b.net === null ? -1 : b.net - a.net || compareByCost(a, b)));
  }
  if (sort === "tier") return list.sort((a, b) => TIER_ORDER.indexOf(b.writ.tier) - TIER_ORDER.indexOf(a.writ.tier) || compareByCost(a, b));
  const zoneOf = (row: WritRow) => (row.turnIn ? zoneName(row.turnIn.zone) : "￿");
  return list.sort((a, b) => zoneOf(a).localeCompare(zoneOf(b), "fr") || compareByCost(a, b));
}

export type WritGroup = { zone: number | null; rows: WritRow[] };

/**
 * Commissions regroupées par zone de remise, dans l'ordre du tri : la zone de la première ligne d'abord, et
 * chaque zone garde l'ordre de ses lignes. Les commissions sans lieu connu ferment la liste.
 */
export function groupWritRows(rows: readonly WritRow[]): WritGroup[] {
  const groups = new Map<number | null, WritRow[]>();
  for (const row of rows) {
    const zone = row.turnIn?.zone ?? null;
    const group = groups.get(zone);
    if (group) group.push(row);
    else groups.set(zone, [row]);
  }
  const list = [...groups].map(([zone, members]) => ({ zone, rows: members }));
  return [...list.filter((group) => group.zone !== null), ...list.filter((group) => group.zone === null)];
}

/**
 * Paramètres de l'adresse à garder en champs cachés dans un autre formulaire de la page (la maison et
 * la réputation voulue dans les filtres du tableau, les filtres dans le formulaire du plan).
 */
export function keptParams(params: SearchParams, keys: readonly string[]): { name: string; value: string }[] {
  return keys.flatMap((name) => {
    const value = param(params, name);
    return value === "" ? [] : [{ name, value }];
  });
}

/** Paramètres de l'adresse que la page lit. */
export const WRIT_PARAMS = ["q", "tier", "prof", "zone", "craft", "sort", "group", "house", "rep"] as const;

/** Adresse de la page avec des paramètres changés (vide : retiré), les autres paramètres connus gardés. */
export function writsHref(params: SearchParams, changes: Readonly<Record<string, string>>): string {
  const query = new URLSearchParams();
  for (const name of WRIT_PARAMS) {
    const value = Object.hasOwn(changes, name) ? changes[name] : param(params, name);
    if (value) query.set(name, value);
  }
  const text = query.toString();
  return text ? `/writs?${text}` : "/writs";
}
