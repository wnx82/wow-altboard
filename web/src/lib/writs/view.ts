import { param, textMatches, textParam, type SearchParams, type TextFilter } from "@/lib/dashboard/roster-filter";
import { compareByCost, PROFESSION_LABELS, TIER_ORDER, type WritRow } from "./analysis";
import { ZONE_NAMES } from "./data";
import type { WritProfession, WritTier } from "./types";

// Filtres et tri du tableau des commissions, lus dans l'adresse. Pur, sans base.

export const WRIT_SORTS = { cost: "Coût par 100 réputation", net: "Ce que ça rapporte", tier: "Rang", zone: "Zone de remise" } as const;
export type WritSort = keyof typeof WRIT_SORTS;

export type WritFilter = {
  tier: WritTier | null;
  profession: WritProfession | null;
  /** Seulement les objets qu'un de vos personnages sait fabriquer. */
  craftable: boolean;
  zone: number | null;
  /** Commission ou objet demandé, par son nom. */
  text: TextFilter;
  sort: WritSort;
};

export function readWritFilter(params: SearchParams): WritFilter {
  const tier = param(params, "tier");
  const profession = param(params, "prof");
  const zone = Number(param(params, "zone"));
  const sort = param(params, "sort");
  return {
    tier: (TIER_ORDER as readonly string[]).includes(tier) ? (tier as WritTier) : null,
    profession: Object.hasOwn(PROFESSION_LABELS, profession) ? (profession as WritProfession) : null,
    craftable: param(params, "craft") === "1",
    zone: Number.isInteger(zone) && Object.hasOwn(ZONE_NAMES, zone) ? zone : null,
    text: textParam(params, "q"),
    sort: Object.hasOwn(WRIT_SORTS, sort) ? (sort as WritSort) : "cost",
  };
}

export const writFilterActive = (filter: WritFilter) =>
  filter.tier !== null || filter.profession !== null || filter.craftable || filter.zone !== null || filter.text.needle !== "" || filter.sort !== "cost";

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
