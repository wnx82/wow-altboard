import type { Stats } from "./stats";

// Poids des caractéristiques par spécialisation, pour classer les objets que l'on possède au niveau
// 60. Valeurs approchées, à la façon des tableaux de la communauté WoW Classic : une unité de la
// caractéristique principale vaut 1 (puissance des sorts, soins, puissance d'attaque, endurance d'un
// tank), un pour cent de critique ou de toucher vaut ce qu'il rapporterait en dégâts. Ni plafond de
// toucher ni effet déclenché : le classement oriente, il ne remplace pas une simulation.
// Les objets de lanceurs de sorts de WoW Forever annoncent souvent « vos chances de coup critique »
// ou « de toucher » sans préciser les sorts (couronne du sorcier, palier 0.5) : pour un lanceur de
// sorts, ces chances comptent comme celles des sorts.

type Weights = Stats & { rangedDps?: number };

const caster = (school: keyof Stats, crit: number, hit: number, extra: Weights = {}): Weights => ({
  spellPower: 1,
  [school]: 1,
  spellCrit: crit,
  spellHit: hit,
  crit,
  hit,
  int: 0.35,
  spi: 0.05,
  sta: 0.1,
  mp5: 0.5,
  spellPen: 0.3,
  rangedDps: 0.3,
  ...extra,
});

const healer = (int: number, spi: number, crit: number, mp5: number): Weights => ({
  healing: 1,
  spellPower: 1,
  int,
  spi,
  spellCrit: crit,
  crit,
  mp5,
  sta: 0.1,
  rangedDps: 0.1,
});

const melee = (extra: Weights): Weights => ({ ap: 1, sta: 0.2, armor: 0.01, ...extra });

const tank = (extra: Weights): Weights => ({ sta: 1.5, armor: 0.1, defense: 1.5, dodge: 16, parry: 14, blockChance: 9, blockValue: 0.4, ...extra });

const hunter = (agi: number, crit: number): Weights => ({ agi, rap: 1, ap: 1, crit, hit: 22, rangedDps: 14, dps: 0.5, int: 0.35, mp5: 0.6, sta: 0.2 });

export const SPEC_WEIGHTS: Readonly<Record<string, Weights>> = {
  "warrior/arms": melee({ str: 2.2, agi: 1.3, crit: 26, hit: 22, dps: 16, weaponSkill: 7 }),
  "warrior/fury": melee({ str: 2.2, agi: 1.3, crit: 28, hit: 25, dps: 14, weaponSkill: 8 }),
  "warrior/protection": tank({ str: 0.8, agi: 1, hit: 8, crit: 5, ap: 0.3, dps: 2, weaponSkill: 3 }),
  "paladin/holy": healer(0.9, 0.05, 9, 1.3),
  "paladin/protection": tank({ spellPower: 0.6, holyDamage: 0.6, int: 0.3, str: 0.5, agi: 0.7, hit: 6, dps: 1 }),
  "paladin/retribution": melee({ str: 2.2, agi: 1, crit: 22, hit: 18, dps: 15, weaponSkill: 5, spellPower: 0.35, holyDamage: 0.35, int: 0.3 }),
  "paladin/shockadin": caster("holyDamage", 9, 11, { int: 0.5, mp5: 0.8 }),
  "hunter/beast-mastery": hunter(2.3, 24),
  "hunter/marksmanship": hunter(2.4, 28),
  "hunter/survival": hunter(2.6, 26),
  "hunter/survival-melee": melee({ agi: 2.2, str: 1, crit: 26, hit: 22, dps: 14, weaponSkill: 6, int: 0.2 }),
  "rogue/assassination": melee({ agi: 2.2, str: 1, crit: 30, hit: 22, dps: 12, weaponSkill: 7 }),
  "rogue/combat": melee({ agi: 2.2, str: 1, crit: 26, hit: 24, dps: 14, weaponSkill: 9 }),
  "rogue/subtlety": melee({ agi: 2.1, str: 1, crit: 24, hit: 22, dps: 12, weaponSkill: 6 }),
  "priest/discipline": healer(0.7, 0.5, 6, 1.6),
  "priest/holy": healer(0.6, 0.6, 6, 1.6),
  "priest/shadow": caster("shadowDamage", 2, 12, { spi: 0.15 }),
  "shaman/elemental": caster("natureDamage", 10, 11, { fireDamage: 0.3, frostDamage: 0.2 }),
  "shaman/enhancement": melee({ str: 2.2, agi: 1.2, crit: 22, hit: 18, dps: 16, weaponSkill: 5, int: 0.25 }),
  "shaman/restoration": healer(0.7, 0.1, 7, 1.6),
  "mage/arcane": caster("arcaneDamage", 9, 12, { int: 0.6, spi: 0.3, mp5: 0.8, fireDamage: 0.3, frostDamage: 0.3 }),
  "mage/fire": caster("fireDamage", 11, 12),
  "mage/frost": caster("frostDamage", 8, 12),
  "warlock/affliction": caster("shadowDamage", 4, 13, { sta: 0.3 }),
  "warlock/demonology": caster("shadowDamage", 6, 12, { sta: 0.4, fireDamage: 0.3 }),
  "warlock/destruction": caster("shadowDamage", 10, 12, { sta: 0.3, fireDamage: 0.3 }),
  "druid/balance": caster("arcaneDamage", 9, 11, { arcaneDamage: 0.7, natureDamage: 0.4 }),
  // En forme animale, les dégâts de l'arme ne comptent pas, et l'armure des objets est multipliée en ours.
  "druid/feral-dps": melee({ str: 2.4, agi: 1.6, crit: 24, hit: 20, int: 0.1 }),
  "druid/feral-tank": tank({ armor: 0.3, str: 0.7, agi: 1.3, hit: 6, crit: 4, ap: 0.3, parry: 0, blockChance: 0, blockValue: 0 }),
  "druid/restoration": healer(0.6, 0.6, 5, 1.5),
};

export type SpecWeights = Weights;

/** Poids d'une spécialisation ; null si elle n'en a pas. */
export const weightsOf = (spec: string): Weights | null => SPEC_WEIGHTS[spec] ?? null;
