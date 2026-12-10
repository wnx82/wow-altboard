import { fitsSlot, PLANNER_SLOTS, type PlannerSlot } from "@/lib/dashboard/gear-planner";
import type { Holding } from "@/lib/dashboard/inventory-view";
import type { GearSpec } from "../gear";
import { type ItemStats, STAT_KEYS, STAT_LABELS, type StatKey, type Stats } from "./stats";
import type { SpecWeights } from "./weights";

// Meilleur équipement parmi les objets que l'on possède, au niveau 60 : chaque objet reçoit une
// valeur (ses caractéristiques pondérées par la spécialisation), puis chaque emplacement prend le
// meilleur. Les bonus d'ensemble comptent : pour chaque ensemble dont on a au moins deux pièces, les
// combinaisons de pièces sont essayées et gardées si le total, bonus compris, y gagne. Le mode
// « résistance au feu » classe d'abord par résistance au feu, la spécialisation départageant.
// Module pur : le navigateur le recalcule quand on change de mode.

export type OwnedItem = {
  itemKey: string;
  name: string | null;
  quality: number | null;
  icon: string | null;
  spec: GearSpec;
  stats: ItemStats;
  /** Exemplaires disponibles, celui que porte le personnage compris. */
  copies: number;
  /** Porté par le personnage. */
  worn: boolean;
  /** Premier exemplaire en réserve (le sien d'abord) ; null pour un objet seulement porté. */
  holding: Holding | null;
};

export type OwnedMode = "raid" | "feu";

export const OWNED_MODES: readonly { value: OwnedMode; label: string; hint: string }[] = [
  { value: "raid", label: "BiS de mes objets", hint: "Le meilleur équipement que vos personnages possèdent, d'après les caractéristiques et la spécialisation" },
  { value: "feu", label: "Résistance au feu", hint: "Le plus de résistance au feu possible avec vos objets, pour Onyxia ou le Cœur du Magma" },
];

/** Une place d'équipement : un emplacement, ou l'un des deux anneaux et des deux bijoux. */
export type Place = { id: string; slot: PlannerSlot; index: number };

export const PLACES: readonly Place[] = PLANNER_SLOTS.flatMap((slot) => Array.from({ length: slot.count }, (_, index) => ({ id: slot.count === 1 ? slot.id : `${slot.id}:${index}`, slot, index })));

const TWO_HAND = 17;
const RANGED_TYPES = new Set([15, 25, 26]);
const FIRE_FACTOR = 1000;
/**
 * Résistance au feu : un objet déjà porté l'emporte sur un autre de même résistance, quelle que soit
 * sa valeur pour la spécialisation ; un point de résistance de plus l'emporte toujours.
 */
const KEEP_WORN = FIRE_FACTOR / 2;

export type OwnedPick = { place: Place; item: OwnedItem | null; value: number };
export type SetSummary = {
  name: string;
  size: number;
  have: number;
  /** scored : le bonus a des caractéristiques chiffrées (un effet déclenché n'en a pas). */
  bonuses: { count: number; text: string; active: boolean; value: number; scored: boolean }[];
};
export type OwnedBuild = { picks: OwnedPick[]; total: number; sets: SetSummary[]; fireRes: number };
export type OwnedPlan = { best: OwnedBuild; worn: OwnedBuild };

export type OwnedInput = {
  items: readonly OwnedItem[];
  classToken: string;
  weights: SpecWeights;
  mode: OwnedMode;
  /** Objets portés par place (clé de l'objet), pour la comparaison. */
  worn: Readonly<Record<string, string>>;
};

/** Valeur des caractéristiques ; l'arme de main gauche ne frappe qu'à moitié. */
export function statValue(stats: Stats, weights: SpecWeights, options: { ranged?: boolean; offHand?: boolean } = {}): number {
  let value = 0;
  for (const key of STAT_KEYS) {
    const amount = stats[key];
    if (!amount) continue;
    if (key === "dps") value += amount * (options.ranged ? (weights.rangedDps ?? 0) : (weights.dps ?? 0) * (options.offHand ? 0.5 : 1));
    else value += amount * (weights[key] ?? 0);
  }
  return value;
}

/** Valeur d'une place selon le mode : résistance au feu d'abord en mode « feu ». */
function scorer(weights: SpecWeights, mode: OwnedMode) {
  return (stats: Stats, options: { ranged?: boolean; offHand?: boolean } = {}) => statValue(stats, weights, options) + (mode === "feu" ? (stats.fireRes ?? 0) * FIRE_FACTOR : 0);
}

/** Les caractéristiques qui pèsent le plus dans la valeur d'un objet, en texte court. */
export function topStats(stats: Stats, weights: SpecWeights, count = 3): string[] {
  return (Object.entries(stats) as [StatKey, number][])
    .map(([key, amount]) => ({ key, amount, weight: Math.abs(amount * (key === "dps" ? Math.max(weights.dps ?? 0, weights.rangedDps ?? 0) : (weights[key] ?? 0))) }))
    .filter((entry) => entry.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, count)
    .map(({ key, amount }) => (STAT_LABELS[key].startsWith("%") ? `${amount} ${STAT_LABELS[key]}` : `+${amount} ${STAT_LABELS[key]}`));
}

export function planOwned(input: OwnedInput): OwnedPlan {
  const score = scorer(input.weights, input.mode);
  const target = { classToken: input.classToken, level: 60, character: null };
  const fits = (item: OwnedItem, place: Place) => fitsSlot(item.spec, place.slot, target);
  const valueAt = (item: OwnedItem, place: Place) =>
    score(item.stats.stats, { ranged: RANGED_TYPES.has(item.spec.inventoryType), offHand: place.slot.id === "main-gauche" }) + (input.mode === "feu" && item.worn ? KEEP_WORN : 0);

  // Candidats de chaque emplacement, du plus fort au plus faible (valeur sans bonus d'ensemble).
  const ranked = new Map<string, OwnedItem[]>();
  for (const slot of PLANNER_SLOTS) {
    const place = PLACES.find((candidate) => candidate.slot.id === slot.id)!;
    ranked.set(
      slot.id,
      input.items.filter((item) => fits(item, place)).sort((a, b) => valueAt(b, place) - valueAt(a, place) || Number(b.worn) - Number(a.worn)),
    );
  }

  const setValue = (chosen: readonly (OwnedItem | null)[]) => {
    const counts = new Map<string, { set: NonNullable<ItemStats["set"]>; have: number }>();
    for (const item of chosen) {
      const set = item?.stats.set;
      if (!set) continue;
      const entry = counts.get(set.name) ?? { set, have: 0 };
      entry.have += 1;
      counts.set(set.name, entry);
    }
    let value = 0;
    let fireRes = 0;
    const sets: SetSummary[] = [];
    for (const { set, have } of counts.values()) {
      const bonuses = set.bonuses.map((bonus) => ({
        count: bonus.count,
        text: bonus.text,
        active: have >= bonus.count,
        value: score(bonus.stats),
        scored: Object.keys(bonus.stats).length > 0,
      }));
      for (const bonus of set.bonuses) {
        if (have < bonus.count) continue;
        value += score(bonus.stats);
        fireRes += bonus.stats.fireRes ?? 0;
      }
      sets.push({ name: set.name, size: set.size, have, bonuses });
    }
    return { value, fireRes, sets: sets.sort((a, b) => b.have - a.have || a.name.localeCompare(b.name)) };
  };

  const build = (assigned: ReadonlyMap<string, OwnedItem | null>): OwnedBuild => {
    const picks = PLACES.map((place) => {
      const item = assigned.get(place.id) ?? null;
      return { place, item, value: item ? valueAt(item, place) : 0 };
    });
    const sets = setValue(picks.map((pick) => pick.item));
    const fireRes = picks.reduce((sum, pick) => sum + (pick.item?.stats.stats.fireRes ?? 0), 0) + sets.fireRes;
    return { picks, total: picks.reduce((sum, pick) => sum + pick.value, 0) + sets.value, sets: sets.sets, fireRes };
  };

  /** Complète les places libres avec le meilleur objet disponible ; null si les places imposées se contredisent. */
  const fill = (forced: ReadonlyMap<string, OwnedItem>): Map<string, OwnedItem | null> | null => {
    const used = new Map<string, number>();
    const take = (item: OwnedItem) => used.set(item.itemKey, (used.get(item.itemKey) ?? 0) + 1);
    const free = (item: OwnedItem) => {
      const count = used.get(item.itemKey) ?? 0;
      return count < item.copies && !(item.stats.unique && count > 0);
    };
    for (const item of forced.values()) {
      if (!free(item)) return null;
      take(item);
    }
    const assigned = new Map<string, OwnedItem | null>(forced);
    const pickFor = (place: Place, accept: (item: OwnedItem) => boolean = () => true) => {
      // Un objet sans valeur pour la spécialisation n'est proposé que s'il est déjà porté.
      const item = (ranked.get(place.slot.id) ?? []).find((candidate) => free(candidate) && accept(candidate) && (valueAt(candidate, place) > 0 || candidate.worn)) ?? null;
      if (item) take(item);
      return item;
    };
    for (const place of PLACES) {
      if (place.slot.id === "arme" || place.slot.id === "main-gauche" || assigned.has(place.id)) continue;
      assigned.set(place.id, pickFor(place));
    }

    // Armes : une arme à deux mains seule, ou une arme en main droite et une en main gauche.
    const mainPlace = PLACES.find((place) => place.slot.id === "arme")!;
    const offPlace = PLACES.find((place) => place.slot.id === "main-gauche")!;
    const forcedMain = forced.get(mainPlace.id);
    const forcedOff = forced.get(offPlace.id);
    if (forcedMain?.spec.inventoryType === TWO_HAND && forcedOff) return null;
    if (forcedMain) {
      assigned.set(offPlace.id, forcedMain.spec.inventoryType === TWO_HAND ? null : (forcedOff ?? pickFor(offPlace)));
      return assigned;
    }
    if (forcedOff) {
      assigned.set(mainPlace.id, pickFor(mainPlace, (item) => item.spec.inventoryType !== TWO_HAND));
      return assigned;
    }
    const twoHand = (ranked.get("arme") ?? []).find((item) => item.spec.inventoryType === TWO_HAND && free(item)) ?? null;
    const twoHandValue = twoHand ? valueAt(twoHand, mainPlace) : 0;
    const main = (ranked.get("arme") ?? []).find((item) => item.spec.inventoryType !== TWO_HAND && free(item)) ?? null;
    if (main) take(main);
    const off = (ranked.get("main-gauche") ?? []).find((item) => free(item) && (valueAt(item, offPlace) > 0 || item.worn)) ?? null;
    if (main) used.set(main.itemKey, (used.get(main.itemKey) ?? 1) - 1);
    const pairValue = (main ? valueAt(main, mainPlace) : 0) + (off ? valueAt(off, offPlace) : 0);
    if (twoHand && twoHandValue >= pairValue) {
      take(twoHand);
      assigned.set(mainPlace.id, twoHand);
      assigned.set(offPlace.id, null);
    } else {
      if (main) take(main);
      if (off) take(off);
      assigned.set(mainPlace.id, main);
      assigned.set(offPlace.id, off);
    }
    return assigned;
  };

  let forced = new Map<string, OwnedItem>();
  let best = build(fill(forced)!);

  // Ensembles dont on possède au moins deux pièces : chaque combinaison de pièces est essayée.
  const sets = new Map<string, OwnedItem[]>();
  for (const item of input.items) {
    const name = item.stats.set?.name;
    if (!name || item.stats.set!.bonuses.length === 0) continue;
    sets.set(name, [...(sets.get(name) ?? []), item]);
  }
  const pieceSets = [...sets.entries()].filter(([, pieces]) => pieces.length >= 2);
  for (let pass = 0; pass < 2; pass++) {
    for (const [name, pieces] of pieceSets) {
      // Les pièces de cet ensemble imposées au tour précédent sont remises en jeu.
      const base = new Map([...forced].filter(([, item]) => item.stats.set?.name !== name));
      const tried = pieces.slice(0, 10);
      let bestForced = forced;
      for (let mask = 0; mask < 1 << tried.length; mask++) {
        const next = new Map(base);
        let ok = true;
        for (let bit = 0; bit < tried.length && ok; bit++) {
          if (!(mask & (1 << bit))) continue;
          const piece = tried[bit];
          const place = PLACES.find((candidate) => fits(piece, candidate) && !next.has(candidate.id) && !(candidate.slot.id === "main-gauche" && piece.spec.inventoryType === TWO_HAND));
          if (!place) ok = false;
          else next.set(place.id, piece);
        }
        if (!ok) continue;
        const assigned = fill(next);
        if (!assigned) continue;
        const candidate = build(assigned);
        if (candidate.total > best.total + 1e-9) {
          best = candidate;
          bestForced = next;
        }
      }
      forced = bestForced;
    }
  }

  // Ce que porte le personnage, avec les mêmes règles de valeur.
  const byKey = new Map(input.items.map((item) => [item.itemKey, item]));
  const worn = build(new Map(PLACES.map((place) => [place.id, byKey.get(input.worn[place.id] ?? "") ?? null])));
  return { best, worn };
}
