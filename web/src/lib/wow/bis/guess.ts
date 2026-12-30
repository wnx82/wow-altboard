import { type BisSpec, findSpec } from "./specs";

// Spécialisation supposée d'un personnage qui n'en a pas choisi, pour montrer son BiS sans attendre un
// clic. Aucun addon ne relève les talents : ses statistiques et son arme en disent assez pour séparer
// soigneur, tank, lanceur de sorts et combattant ; le reste vient d'un choix par défaut, annoncé comme
// tel. Une supposition n'est jamais enregistrée : seul le choix de l'utilisateur l'est. Module pur.

export type SpecClues = {
  level: number | null;
  spellPower: number | null;
  healing: number | null;
  attackPower: number | null;
  defense: number | null;
  /** Classe et sous-classe d'objet de l'arme tenue en main droite. */
  weapon: { itemClass: number; subclass: number } | null;
};

/** clue : ce qui a servi (« d'après ses statistiques : … ») ; null pour un choix par défaut. */
export type SpecGuess = { spec: BisSpec; clue: string | null };

type Role = "heal" | "tank" | "caster";

/** Spécialisation retenue par rôle ; fallback quand rien ne tranche. */
const BY_ROLE: Readonly<Record<string, Partial<Record<Role, string>> & { fallback: string }>> = {
  WARRIOR: { tank: "warrior/protection", fallback: "warrior/fury" },
  PALADIN: { heal: "paladin/holy", tank: "paladin/protection", caster: "paladin/shockadin", fallback: "paladin/retribution" },
  HUNTER: { fallback: "hunter/marksmanship" },
  ROGUE: { fallback: "rogue/combat" },
  // Sacré et Discipline ont les mêmes listes chez wowtbc.gg.
  PRIEST: { heal: "priest/holy", caster: "priest/shadow", fallback: "priest/shadow" },
  SHAMAN: { heal: "shaman/restoration", caster: "shaman/elemental", fallback: "shaman/enhancement" },
  MAGE: { fallback: "mage/frost" },
  WARLOCK: { fallback: "warlock/affliction" },
  DRUID: { heal: "druid/restoration", tank: "druid/feral-tank", caster: "druid/balance", fallback: "druid/feral-dps" },
};

const WEAPON = 2;
/** Haches, masses et épées à deux mains, armes d'hast, bâtons. */
const TWO_HANDED = new Set([1, 5, 6, 8, 10]);
const DAGGER = 15;

/** En dessous, un bonus de sorts ou de soins vient d'un objet pris au passage, pas d'un choix. */
const MIN_BONUS = 30;
/** Points de défense au-delà du maximum du niveau (cinq par niveau) qui trahissent un équipement de tank. */
const TANK_DEFENSE = 15;

function readRole(clues: SpecClues): { role: Role; clue: string } | null {
  const spellPower = clues.spellPower ?? 0;
  const healing = clues.healing ?? 0;
  const attackPower = clues.attackPower ?? 0;
  const defense = clues.defense ?? 0;
  if (clues.level !== null && defense >= clues.level * 5 + TANK_DEFENSE) return { role: "tank", clue: `d'après ses statistiques : ${defense} en défense` };
  // Les objets de soigneur donnent bien plus de soins que de dégâts ; la puissance des sorts, autant des deux.
  if (healing >= MIN_BONUS && healing >= spellPower * 1.25) return { role: "heal", clue: `d'après ses statistiques : ${healing} en soins pour ${spellPower} en puissance des sorts` };
  if (spellPower >= MIN_BONUS && spellPower * 2 > attackPower) return { role: "caster", clue: `d'après ses statistiques : ${spellPower} en puissance des sorts` };
  return null;
}

/** Spécialisation la plus probable ; null pour une classe sans liste BiS. */
export function guessSpec(classToken: string | null, clues: SpecClues): SpecGuess | null {
  const choices = classToken === null ? undefined : BY_ROLE[classToken];
  if (!choices) return null;
  const guess = (key: string, clue: string | null): SpecGuess => ({ spec: findSpec(key)!, clue });
  const read = readRole(clues);
  const key = read && choices[read.role];
  if (read && key) return guess(key, read.clue);
  if (clues.weapon?.itemClass === WEAPON) {
    if (classToken === "WARRIOR") return TWO_HANDED.has(clues.weapon.subclass) ? guess("warrior/arms", "d'après son arme à deux mains") : guess("warrior/fury", "d'après son arme à une main");
    if (classToken === "ROGUE") return clues.weapon.subclass === DAGGER ? guess("rogue/assassination", "d'après sa dague") : guess("rogue/combat", "d'après son arme, autre qu'une dague");
  }
  return guess(choices.fallback, null);
}
