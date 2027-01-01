import type { GearSpec } from "../gear";
import { ENCHANTS } from "./enchants-data";
import type { GearSlotId } from "./guide";
import { type ItemSource, itemSource } from "./sources";
import { STAT_LABELS, type StatKey, type Stats } from "./stats";
import type { weightsOf } from "./weights";

// Enchantements permanents possibles sur un objet, classés pour une spécialisation. Le catalogue
// (enchants-data.ts) vient de wowtbc.gg pour les emplacements et les chiffres, des bulles françaises de
// Wowhead pour les noms, les effets et les composants. Fonctions pures.

/** Caractéristiques d'un enchantement : celles des objets, et quelques-unes propres aux enchantements. */
export type EnchantStat = StatKey | "spellDamage" | "haste" | "health" | "mana" | "weaponDamage";
export type EnchantStats = Partial<Record<EnchantStat, number>>;

export type EnchantData = {
  /** Identifiant de l'effet, celui que porte le lien d'un objet enchanté. */
  effect: number;
  name: string;
  /** Emplacements de wowtbc.gg : « head », « two-hand », « off hand » (bouclier, arme), « held in off-hand ». */
  slots: readonly string[];
  /** Types d'arme admis ; absent hors des armes. */
  weapons?: readonly string[];
  stats?: EnchantStats;
  /** Effet qui ne se réduit pas à des caractéristiques, dans les mots du jeu. */
  text?: string;
  /** Objet de métier qui porte l'enchantement (renfort, lunette, pointe de bouclier). */
  item?: number;
  /** Composants : identifiant d'objet et quantité ; absent quand l'enchantement se vend ou se gagne. */
  materials?: readonly (readonly [itemId: number, count: number])[];
  /** Or demandé par la quête, en pièces de cuivre. */
  copper?: number;
  source: string;
  place: string;
};

export type Enchant = EnchantData & { id: number; effectText: string; from: ItemSource };

type Weights = NonNullable<ReturnType<typeof weightsOf>>;

/** Ce qui reçoit un enchantement : l'emplacement au sens du catalogue, et le type d'arme. */
export type EnchantTarget = { slot: string; weapon: string | null };

const SLOTS: Partial<Record<GearSlotId, string>> = {
  tete: "head",
  cou: "neck",
  epaules: "shoulder",
  dos: "back",
  torse: "chest",
  poignets: "wrist",
  mains: "hands",
  jambes: "legs",
  pieds: "feet",
};
/** Types d'arme du catalogue, sous la sous-classe d'arme du jeu. */
const WEAPONS: Readonly<Record<number, string>> = {
  0: "axe",
  1: "axe",
  2: "bow",
  3: "gun",
  4: "mace",
  5: "mace",
  6: "polearm",
  7: "sword",
  8: "sword",
  10: "staff",
  13: "fist weapon",
  15: "dagger",
  18: "crossbow",
};
/** Emplacement d'une arme ou d'un objet de main gauche, sous l'InventoryType du jeu. */
const HAND_SLOTS: Readonly<Record<number, string>> = { 13: "one-hand", 14: "off hand", 15: "ranged", 17: "two-hand", 21: "main hand", 22: "off hand", 23: "held in off-hand", 26: "ranged" };

/** Ce qu'un objet offre à enchanter ; null pour un emplacement sans enchantement, ou une arme aux caractéristiques inconnues. */
export function enchantTarget(slot: GearSlotId, gear: GearSpec | undefined): EnchantTarget | null {
  const armor = SLOTS[slot];
  if (armor) return { slot: armor, weapon: null };
  const hand = gear ? HAND_SLOTS[gear.inventoryType] : undefined;
  if (!gear || !hand) return null;
  if (hand === "off hand" && gear.inventoryType === 14) return { slot: hand, weapon: null };
  if (hand === "held in off-hand") return { slot: hand, weapon: null };
  // Une baguette ou une arme de jet ne se lie à aucun type du catalogue.
  const weapon = WEAPONS[gear.subclass];
  if (!weapon) return null;
  return { slot: hand === "one-hand" && slot === "main-gauche" ? "off hand" : hand, weapon };
}

/** Un objet de cet emplacement peut-il être enchanté ? Une arme de main dont on ignore les caractéristiques : oui. */
export function isEnchantable(slot: GearSlotId, gear: GearSpec | undefined): boolean {
  if (enchantTarget(slot, gear)) return true;
  return !gear && (slot === "arme" || slot === "main-gauche");
}

const fits = (data: EnchantData, target: EnchantTarget) => data.slots.includes(target.slot) && (target.weapon === null ? data.weapons === undefined : (data.weapons?.includes(target.weapon) ?? false));

const LABELS: Readonly<Record<EnchantStat, string>> = {
  ...STAT_LABELS,
  spellPower: "Puissance des sorts",
  spellDamage: "Dégâts des sorts",
  healing: "Soins",
  haste: "% hâte",
  health: "Points de vie",
  mana: "Mana",
  weaponDamage: "Dégâts de l'arme",
};
const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const RESISTANCES: readonly EnchantStat[] = ["fireRes", "natureRes", "frostRes", "shadowRes", "arcaneRes"];
const ATTRIBUTES: readonly EnchantStat[] = ["str", "agi", "sta", "int", "spi"];

/** « +6 Puissance des sorts, +40 Armure », « +1 % hâte ». */
export function statsText(stats: EnchantStats): string {
  const rest = { ...stats };
  const parts: string[] = [];
  const merge = (keys: readonly EnchantStat[], label: string) => {
    const [value] = keys.map((key) => rest[key]);
    if (value === undefined || !keys.every((key) => rest[key] === value)) return;
    for (const key of keys) delete rest[key];
    parts.push(`+${number.format(value)} ${label}`);
  };
  merge(ATTRIBUTES, "à toutes les caractéristiques");
  merge(RESISTANCES, "à toutes les résistances");
  for (const [key, value] of Object.entries(rest) as [EnchantStat, number][]) {
    parts.push(`+${number.format(value)} ${LABELS[key]}`);
  }
  return parts.join(", ");
}

const toEnchant = (id: number, data: EnchantData): Enchant => ({ ...data, id, effectText: data.stats ? statsText(data.stats) : (data.text ?? ""), from: itemSource({ source: data.source, place: data.place }) });

/** Un enchantement du catalogue, sous l'identifiant de son sort. */
export function findEnchant(id: number | null): Enchant | null {
  const data = id === null ? undefined : ENCHANTS[String(id)];
  return data && id !== null ? toEnchant(id, data) : null;
}

/** Enchantement d'un objet porté, d'après l'effet que donne son lien ; le même effet peut servir plusieurs emplacements. */
export function wornEnchant(effect: number, target: EnchantTarget | null): Enchant | null {
  const matches = Object.entries(ENCHANTS).filter(([, data]) => data.effect === effect);
  const match = matches.find(([, data]) => target !== null && fits(data, target)) ?? matches[0];
  return match ? toEnchant(Number(match[0]), match[1]) : null;
}

/** Vitesse d'arme moyenne, pour compter des dégâts d'arme en dégâts par seconde. */
const WEAPON_SPEED = 2.8;

/** Intérêt d'un enchantement pour une spécialisation : ses caractéristiques pondérées ; sert à classer, pas à chiffrer. */
export function enchantScore(stats: EnchantStats | undefined, weights: Weights, ranged = false): number {
  if (!stats) return 0;
  const { spellDamage = 0, healing = 0, haste = 0, health = 0, mana = 0, weaponDamage = 0, ...rest } = stats;
  // La part commune aux soins et aux dégâts est de la puissance des sorts, comme sur les objets.
  const shared = Math.min(spellDamage, healing);
  const plain: Stats = { ...rest, spellPower: (rest.spellPower ?? 0) + spellDamage, healing: healing - shared };
  const base = (Object.entries(plain) as [StatKey, number][]).reduce((sum, [key, value]) => sum + value * (weights[key] ?? 0), 0);
  const dps = ranged ? (weights.rangedDps ?? 0) : (weights.dps ?? 0);
  // Un point d'endurance vaut dix points de vie, un d'intelligence quinze de mana ; un pour cent de hâte, un peu moins qu'un de critique.
  return base + haste * 0.6 * (weights.crit ?? 0) + (health / 10) * (weights.sta ?? 0) + (mana / 15) * (weights.int ?? 0) + (weaponDamage / WEAPON_SPEED) * dps;
}

/** Part du meilleur enchantement en dessous de laquelle un autre ne passe pas pour utile (l'armure d'un combattant). */
const USEFUL_SHARE = 0.15;

/** Même effet, en moins fort : un rang inférieur. */
function outranked(stats: EnchantStats, by: EnchantStats): boolean {
  const keys = Object.keys(stats) as EnchantStat[];
  if (keys.length !== Object.keys(by).length || !keys.every((key) => by[key] !== undefined)) return false;
  return keys.every((key) => by[key]! >= stats[key]!) && keys.some((key) => by[key]! > stats[key]!);
}

export type EnchantChoices = {
  /** Conseillé par la liste, quand il va sur l'objet. */
  recommended: Enchant | null;
  /** Utiles à la spécialisation, les meilleurs d'abord. */
  useful: Enchant[];
  /** Effets déclenchés ou particuliers, que les poids ne savent pas classer. */
  special: Enchant[];
  /** Sans intérêt au combat pour la spécialisation : résistances, armure, métiers, monture… */
  other: Enchant[];
  /** Rangs inférieurs d'un enchantement déjà cité, moins chers. */
  lower: Enchant[];
};

/** Tous les enchantements possibles, du conseillé aux rangs inférieurs. */
export const allEnchants = ({ recommended, useful, special, other, lower }: EnchantChoices): Enchant[] => [...(recommended ? [recommended] : []), ...useful, ...special, ...other, ...lower];

/** Enchantement retenu pour un objet : le choix de l'utilisateur s'il va sur l'objet, sinon le conseillé ; null sans l'un ni l'autre. */
export const pickEnchant = (choices: EnchantChoices | null, chosen: number | null): Enchant | null =>
  (choices && chosen !== null && allEnchants(choices).find((enchant) => enchant.id === chosen)) || (choices?.recommended ?? null);

/** Bonus de récolte, de pêche ou de monture : rien pour le combat. */
const UTILITY = /dépeçage|herboristerie|minage|pêche|monture|récoltez/i;

/** Effet réservé à une classe : le trophée ne sert qu'aux formes animales. */
const CLASS_ONLY: Readonly<Record<number, string>> = { 432190: "DRUID" };

/** Enchantements possibles sur l'un des objets donnés, rangés pour la spécialisation ; null quand il n'y en a aucun. */
export function enchantChoices(input: { targets: readonly EnchantTarget[]; weights: Weights; classToken: string; faction: string | null; recommended: number | null }): EnchantChoices | null {
  const possible = Object.entries(ENCHANTS).flatMap(([id, data]): Enchant[] => {
    if (!input.targets.some((target) => fits(data, target))) return [];
    const only = CLASS_ONLY[Number(id)];
    if (only && only !== input.classToken) return [];
    const enchant = toEnchant(Number(id), data);
    return enchant.from.side !== null && input.faction !== null && enchant.from.side !== input.faction ? [] : [enchant];
  });
  if (possible.length === 0) return null;
  const ranged = input.targets.every((target) => target.slot === "ranged");
  const score = new Map(possible.map((enchant) => [enchant.id, enchantScore(enchant.stats, input.weights, ranged)]));
  const useful = Math.max(...score.values()) * USEFUL_SHARE;
  const recommended = possible.find((enchant) => enchant.id === input.recommended) ?? null;
  const choices: EnchantChoices = { recommended, useful: [], special: [], other: [], lower: [] };
  for (const enchant of possible) {
    if (enchant === recommended) continue;
    if (!enchant.stats) (UTILITY.test(enchant.effectText) ? choices.other : choices.special).push(enchant);
    else if (possible.some((candidate) => candidate.stats && outranked(enchant.stats!, candidate.stats))) choices.lower.push(enchant);
    else if (score.get(enchant.id)! > 0 && score.get(enchant.id)! >= useful) choices.useful.push(enchant);
    else choices.other.push(enchant);
  }
  const byName = (a: Enchant, b: Enchant) => a.name.localeCompare(b.name, "fr");
  const byScore = (a: Enchant, b: Enchant) => score.get(b.id)! - score.get(a.id)! || byName(a, b);
  choices.useful.sort(byScore);
  choices.lower.sort(byScore);
  choices.special.sort(byName);
  choices.other.sort(byName);
  return choices;
}
