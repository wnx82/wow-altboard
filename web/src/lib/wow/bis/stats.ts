import { lineText, type TooltipLine } from "../wowhead-tooltip";

// Caractéristiques d'un objet lues dans sa bulle Wowhead (WoW Forever, en français) : statistiques,
// effets « Équipé : » chiffrés (puissance des sorts, critique, toucher…), résistances et ensemble
// avec ses bonus. Les bulles tiennent compte des suffixes aléatoires (« de la chouette »), que les
// tables du jeu ne décrivent pas. Un effet non reconnu (déclenchement, « Utilise : ») n'est pas
// chiffré : il est gardé en texte pour être signalé. Module pur, partagé par le serveur et le client.

export const STAT_KEYS = [
  "str",
  "agi",
  "sta",
  "int",
  "spi",
  "armor",
  "blockValue",
  "blockChance",
  "defense",
  "dodge",
  "parry",
  "ap",
  "rap",
  "crit",
  "hit",
  "spellPower",
  "healing",
  "fireDamage",
  "frostDamage",
  "shadowDamage",
  "arcaneDamage",
  "natureDamage",
  "holyDamage",
  "spellCrit",
  "spellHit",
  "mp5",
  "spellPen",
  "weaponSkill",
  "dps",
  "fireRes",
  "natureRes",
  "frostRes",
  "shadowRes",
  "arcaneRes",
] as const;

export type StatKey = (typeof STAT_KEYS)[number];
export type Stats = Partial<Record<StatKey, number>>;

export type SetBonus = { count: number; stats: Stats; text: string };
export type ItemSet = { name: string; size: number; bonuses: SetBonus[] };

export type ItemStats = {
  stats: Stats;
  /** Unique, ou unique équipé : un seul exemplaire porté à la fois. */
  unique: boolean;
  set: ItemSet | null;
  /** Effets non chiffrés (déclenchements, « Utilise : »), en texte. */
  unscored: string[];
};

/** Libellés courts, dans l'ordre d'affichage ; « % » pour les chances. */
export const STAT_LABELS: Readonly<Record<StatKey, string>> = {
  str: "Force",
  agi: "Agilité",
  sta: "Endurance",
  int: "Intelligence",
  spi: "Esprit",
  armor: "Armure",
  blockValue: "Valeur de blocage",
  blockChance: "% blocage",
  defense: "Défense",
  dodge: "% esquive",
  parry: "% parade",
  ap: "Puissance d'attaque",
  rap: "Puissance d'attaque à distance",
  crit: "% critique",
  hit: "% toucher",
  spellPower: "Puissance des sorts",
  healing: "Soins",
  fireDamage: "Dégâts de feu",
  frostDamage: "Dégâts de givre",
  shadowDamage: "Dégâts d'ombre",
  arcaneDamage: "Dégâts des arcanes",
  natureDamage: "Dégâts de nature",
  holyDamage: "Dégâts du sacré",
  spellCrit: "% critique des sorts",
  spellHit: "% toucher des sorts",
  mp5: "Mana toutes les 5 s",
  spellPen: "Pénétration des sorts",
  weaponSkill: "Compétence d'arme",
  dps: "Dégâts par seconde",
  fireRes: "Résistance au feu",
  natureRes: "Résistance à la nature",
  frostRes: "Résistance au givre",
  shadowRes: "Résistance à l'ombre",
  arcaneRes: "Résistance aux arcanes",
};

const PRIMARY: Readonly<Record<string, StatKey>> = { force: "str", agilité: "agi", endurance: "sta", intelligence: "int", esprit: "spi" };
const RESISTANCES: Readonly<Record<string, StatKey>> = { feu: "fireRes", nature: "natureRes", givre: "frostRes", ombre: "shadowRes", arcanes: "arcaneRes" };
const SCHOOLS: Readonly<Record<string, StatKey>> = {
  feu: "fireDamage",
  givre: "frostDamage",
  ombre: "shadowDamage",
  arcanes: "arcaneDamage",
  nature: "natureDamage",
  sacré: "holyDamage",
};
const ALL_RESISTANCES: readonly StatKey[] = ["fireRes", "natureRes", "frostRes", "shadowRes", "arcaneRes"];

/** Minuscules, apostrophes droites, espaces simples, sans point final. */
export function normalize(text: string): string {
  return text
    .replace(/[’‘`]/g, "'")
    .replace(/[  ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.$/, "")
    .toLowerCase();
}

const number = (text: string) => Number(text.replace(",", "."));
const PERCENT = String.raw`(\d+(?:[.,]\d+)?) ?%`;

/**
 * Effet chiffré d'une ligne « Équipé : … » ou d'un bonus d'ensemble ; null s'il n'est pas reconnu.
 * Le texte est déjà normalisé et débarrassé de son préfixe.
 */
export function parseEffect(text: string): Stats | null {
  let match: RegExpExecArray | null;
  // Effet déclenché (« 5 % de chances de vous donner 200 points de mana ») : pas une caractéristique.
  if (/chances? d'occurr?ence|\d+(?:[.,]\d+)? ?% de chances? de (?!toucher|coup critique|parer|esquiver|bloquer)|(?:a|ont) une chance de|pendant \d+ ?(?:sec|min)/.test(text)) return null;
  if ((match = /^\+?(\d+) à toutes les résistances$/.exec(text))) return Object.fromEntries(ALL_RESISTANCES.map((key) => [key, Number(match![1])]));
  if ((match = /^\+?(\d+) à la résistance (feu|nature|givre|ombre|arcanes)$/.exec(text))) return { [RESISTANCES[match[2]]]: Number(match[1]) };
  if ((match = /^\+?(\d+) (force|agilité|endurance|intelligence|esprit)$/.exec(text))) return { [PRIMARY[match[2]]]: Number(match[1]) };
  if ((match = /dégâts et (?:les )?soins.*? de (\d+) au maximum/.exec(text))) return { spellPower: Number(match[1]) };
  if ((match = /dégâts .*?sorts et effets (?:de |d'|du )?(feu|givre|ombre|arcanes|nature|sacré) de (\d+) au maximum/.exec(text))) return { [SCHOOLS[match[1]]]: Number(match[2]) };
  if (/soins/.test(text) && !/dégâts/.test(text) && (match = /de (\d+) au maximum/.exec(text))) return { healing: Number(match[1]) };
  if (/critique/.test(text) && /sorts/.test(text) && (match = new RegExp(PERCENT).exec(text))) return { spellCrit: number(match[1]) };
  if (/toucher/.test(text) && /sorts/.test(text) && (match = new RegExp(PERCENT).exec(text))) return { spellHit: number(match[1]) };
  if (/critique/.test(text) && (match = new RegExp(PERCENT).exec(text))) return { crit: number(match[1]) };
  if (/toucher/.test(text) && (match = new RegExp(PERCENT).exec(text))) return { hit: number(match[1]) };
  if (/esquiver/.test(text) && (match = new RegExp(PERCENT).exec(text))) return { dodge: number(match[1]) };
  if (/parer/.test(text) && (match = new RegExp(PERCENT).exec(text))) return { parry: number(match[1]) };
  if (/bloquer/.test(text) && (match = new RegExp(PERCENT).exec(text))) return { blockChance: number(match[1]) };
  if ((match = /valeur de blocage.*? de (\d+)/.exec(text))) return { blockValue: Number(match[1]) };
  if ((match = /puissance d'attaque à distance (?:de )?\+?(\d+)|\+?(\d+) (?:de |à la )puissance d'attaque à distance/.exec(text))) return { rap: Number(match[1] ?? match[2]) };
  if ((match = /^\+?(\d+) (?:de |à la )puissance d'attaque|puissance d'attaque de (\d+)/.exec(text))) return { ap: Number(match[1] ?? match[2]) };
  if ((match = /(\d+) points? de mana toutes les 5 sec/.exec(text))) return { mp5: Number(match[1]) };
  if ((match = /défense augmentée de \+?(\d+)|augmente (?:votre |la )?défense de (\d+)/.exec(text))) return { defense: Number(match[1] ?? match[2]) };
  if ((match = /pénètrent (\d+) de la résistance/.exec(text))) return { spellPen: Number(match[1]) };
  if ((match = /compétence .+? augmentée de \+?(\d+)/.exec(text))) return { weaponSkill: Number(match[1]) };
  if ((match = /^\+?(\d+) armure$/.exec(text))) return { armor: Number(match[1]) };
  return null;
}

function add(target: Stats, extra: Stats) {
  for (const [key, value] of Object.entries(extra) as [StatKey, number][]) target[key] = (target[key] ?? 0) + value;
}

const EFFECT_PREFIX = /^(?:équipé|équiper) ?: ?/;
const SET_TITLE = /^(.+?) \((\d+) pièces?\)$/;
const SET_BONUS = /^\((\d+)\) (?:set|ensemble) ?: ?(.+)$/;

/** Caractéristiques d'une bulle Wowhead. */
export function readItemStats(lines: readonly TooltipLine[]): ItemStats {
  const stats: Stats = {};
  const unscored: string[] = [];
  let unique = false;
  let set: ItemSet | null = null;
  for (const line of lines) {
    if (line.type === "money") continue;
    if (line.type === "pair") continue;
    if (line.indent) continue;
    const raw = lineText(line);
    const text = normalize(raw);
    if (text === "") continue;
    let match: RegExpExecArray | null;
    if (/^unique\b/.test(text)) {
      unique = true;
      continue;
    }
    if ((match = /^armure : (\d+)$/.exec(text))) {
      add(stats, { armor: Number(match[1]) });
      continue;
    }
    if ((match = /^bloquer : (\d+)$/.exec(text))) {
      add(stats, { blockValue: Number(match[1]) });
      continue;
    }
    if ((match = /^\((\d+(?:[.,]\d+)?) dégâts par seconde\)$/.exec(text))) {
      add(stats, { dps: number(match[1]) });
      continue;
    }
    if ((match = SET_TITLE.exec(text)) && line.segments.some((segment) => segment.tone === "gold")) {
      set = { name: raw.trim().replace(/\s*\(\d+ pièces?\)$/, ""), size: Number(match[2]), bonuses: [] };
      continue;
    }
    if ((match = SET_BONUS.exec(text))) {
      const effect = parseEffect(match[2].replace(EFFECT_PREFIX, ""));
      set?.bonuses.push({ count: Number(match[1]), stats: effect ?? {}, text: raw.replace(/^\(\d+\)\s*(?:Set|Ensemble)\s*:\s*/i, "").trim() });
      continue;
    }
    if (/^utilise ?:/.test(text)) {
      unscored.push(raw.trim());
      continue;
    }
    const effectText = text.replace(EFFECT_PREFIX, "");
    const effect = parseEffect(effectText);
    if (effect) add(stats, effect);
    else if (EFFECT_PREFIX.test(text)) unscored.push(raw.trim());
  }
  return { stats, unique, set, unscored: unscored.slice(0, 6) };
}
