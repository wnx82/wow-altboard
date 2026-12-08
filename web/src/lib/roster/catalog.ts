import { CLASS_LABELS } from "@/lib/wow/format";

// Référentiel du plan des personnages : classes et métiers proposés, paliers d'héritage et
// cooldowns visés à terme. Les métiers sont désignés par leur ligne de compétence (skillLine),
// stable et indépendante de la langue.

/** Classes de WoW Forever (niveau 60), dans l'ordre des listes de choix. */
export const ROSTER_CLASSES = ["WARRIOR", "PALADIN", "HUNTER", "ROGUE", "PRIEST", "SHAMAN", "MAGE", "WARLOCK", "DRUID"] as const;

/** Métiers principaux proposés pour un emplacement, dans l'ordre des listes de choix. */
export const ROSTER_PROFESSIONS: readonly { skillLine: number; label: string }[] = [
  { skillLine: 171, label: "Alchimie" },
  { skillLine: 197, label: "Couture" },
  { skillLine: 393, label: "Dépeçage" },
  { skillLine: 333, label: "Enchantement" },
  { skillLine: 164, label: "Forge" },
  { skillLine: 182, label: "Herboristerie" },
  { skillLine: 202, label: "Ingénierie" },
  { skillLine: 186, label: "Minage" },
  { skillLine: 165, label: "Travail du cuir" },
];

/** Métiers reconnus à l'import en plus des précédents (absents de WoW Forever à ce jour). */
const EXTRA_PROFESSIONS: readonly { skillLine: number; label: string }[] = [
  { skillLine: 755, label: "Joaillerie" },
  { skillLine: 773, label: "Calligraphie" },
];

const PROFESSION_LABELS = new Map([...ROSTER_PROFESSIONS, ...EXTRA_PROFESSIONS].map((profession) => [profession.skillLine, profession.label]));

export function isRosterProfession(skillLine: number): boolean {
  return PROFESSION_LABELS.has(skillLine);
}

export function isRosterClass(token: string): boolean {
  return Object.hasOwn(CLASS_LABELS, token);
}

/** Libellé d'un métier du plan ; une ligne inconnue reste lisible plutôt que devinée. */
export function professionLabel(skillLine: number): string {
  return PROFESSION_LABELS.get(skillLine) ?? `Métier ${skillLine}`;
}

/** Palier qui rapporte un point d'héritage. */
export const HERITAGE_RANK = 150;

/** Métiers d'artisanat dont le palier 150 rapporte un point d'héritage : six par compte. */
export const HERITAGE_PROFESSIONS: readonly number[] = [197, 171, 333, 165, 164, 202];

export function isHeritageProfession(skillLine: number): boolean {
  return HERITAGE_PROFESSIONS.includes(skillLine);
}

/**
 * Cooldowns rentables une fois les métiers montés au-delà de 150. spells : sorts (ou objet, en
 * négatif, comme sur le tableau des cooldowns) qui montrent qu'un personnage le fait déjà.
 */
export const ROSTER_COOLDOWNS: readonly { key: string; label: string; skillLine: number; requirement: string; spells: readonly number[] }[] = [
  { key: "mooncloth", label: "Étoffe lunaire", skillLine: 197, requirement: "Couture 250", spells: [18560] },
  { key: "arcanite", label: "Transmutation d'arcanite", skillLine: 171, requirement: "Alchimie 275", spells: [17187] },
  { key: "salt", label: "Sel de fonderoc raffiné", skillLine: 165, requirement: "Travail du cuir 250 et salière", spells: [19566, -15846] },
];

// Noms reconnus à l'import, sans accents ni majuscules : libellés du jeu, formes féminines,
// noms anglais et quelques abréviations courantes.
const CLASS_ALIASES: Record<string, string[]> = {
  WARRIOR: ["guerriere", "warrior"],
  HUNTER: ["chasseresse", "hunter"],
  ROGUE: ["voleuse", "rogue"],
  PRIEST: ["pretresse", "priest"],
  SHAMAN: ["chamane", "shaman"],
  WARLOCK: ["warlock", "demo"],
  DRUID: ["druidesse", "druid"],
};

const PROFESSION_ALIASES: Record<number, string[]> = {
  171: ["alchemy", "alchi"],
  197: ["tailoring"],
  393: ["skinning"],
  333: ["enchanting", "enchant"],
  164: ["blacksmithing"],
  182: ["herbalism", "herbo"],
  202: ["engineering", "inge"],
  186: ["mining"],
  165: ["leatherworking", "tdc", "cuir"],
  755: ["jewelcrafting"],
  773: ["inscription"],
};

/** Texte comparable : sans accents, en minuscules, séparateurs ramenés à une espace. */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[\s\t|;,/]+/g, " ")
    .trim();
}

/** Noms et jetons, les plus longs d'abord : « chasseur de demons » avant « chasseur ». */
const byLength = (entries: [string, string | number][]) => entries.sort((a, b) => b[0].length - a[0].length);

export const CLASS_NAMES: readonly [string, string][] = byLength([
  ...Object.entries(CLASS_LABELS).map(([token, label]) => [fold(label), token] as [string, string]),
  ...Object.entries(CLASS_ALIASES).flatMap(([token, aliases]) => aliases.map((alias) => [alias, token] as [string, string])),
]) as [string, string][];

export const PROFESSION_NAMES: readonly [string, number][] = byLength([
  ...[...PROFESSION_LABELS].map(([skillLine, label]) => [fold(label), skillLine] as [string, number]),
  ...Object.entries(PROFESSION_ALIASES).flatMap(([skillLine, aliases]) => aliases.map((alias) => [alias, Number(skillLine)] as [string, number])),
]) as [string, number][];
