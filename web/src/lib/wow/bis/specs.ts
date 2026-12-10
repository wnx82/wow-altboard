// Spécialisations dont Wowhead publie un guide « Best in Slot » pour WoW Forever, au niveau 60.
// Relevé le 2026-12-10 : 26 guides à l'adresse /forever/guide/classes/<classe>/<spé>/bis-gear. Le
// druide farouche n'en a pas : son adresse renvoie vers le guide de la version actuelle du jeu.

export type BisRole = "dps" | "tank" | "heal";

/** Une spécialisation : sa clé (chemin du guide chez Wowhead), sa classe et son nom en jeu. */
export type BisSpec = { key: string; classToken: string; label: string; role: BisRole };

export const BIS_SPECS: readonly BisSpec[] = [
  { key: "warrior/arms", classToken: "WARRIOR", label: "Armes", role: "dps" },
  { key: "warrior/fury", classToken: "WARRIOR", label: "Fureur", role: "dps" },
  { key: "warrior/protection", classToken: "WARRIOR", label: "Protection", role: "tank" },
  { key: "paladin/holy", classToken: "PALADIN", label: "Sacré", role: "heal" },
  { key: "paladin/protection", classToken: "PALADIN", label: "Protection", role: "tank" },
  { key: "paladin/retribution", classToken: "PALADIN", label: "Vindicte", role: "dps" },
  { key: "hunter/beast-mastery", classToken: "HUNTER", label: "Maîtrise des bêtes", role: "dps" },
  { key: "hunter/marksmanship", classToken: "HUNTER", label: "Précision", role: "dps" },
  { key: "hunter/survival", classToken: "HUNTER", label: "Survie", role: "dps" },
  { key: "rogue/assassination", classToken: "ROGUE", label: "Assassinat", role: "dps" },
  { key: "rogue/combat", classToken: "ROGUE", label: "Combat", role: "dps" },
  { key: "rogue/subtlety", classToken: "ROGUE", label: "Finesse", role: "dps" },
  { key: "priest/discipline", classToken: "PRIEST", label: "Discipline", role: "heal" },
  { key: "priest/holy", classToken: "PRIEST", label: "Sacré", role: "heal" },
  { key: "priest/shadow", classToken: "PRIEST", label: "Ombre", role: "dps" },
  { key: "shaman/elemental", classToken: "SHAMAN", label: "Élémentaire", role: "dps" },
  { key: "shaman/enhancement", classToken: "SHAMAN", label: "Amélioration", role: "dps" },
  { key: "shaman/restoration", classToken: "SHAMAN", label: "Restauration", role: "heal" },
  { key: "mage/arcane", classToken: "MAGE", label: "Arcanes", role: "dps" },
  { key: "mage/fire", classToken: "MAGE", label: "Feu", role: "dps" },
  { key: "mage/frost", classToken: "MAGE", label: "Givre", role: "dps" },
  { key: "warlock/affliction", classToken: "WARLOCK", label: "Affliction", role: "dps" },
  { key: "warlock/demonology", classToken: "WARLOCK", label: "Démonologie", role: "dps" },
  { key: "warlock/destruction", classToken: "WARLOCK", label: "Destruction", role: "dps" },
  { key: "druid/balance", classToken: "DRUID", label: "Équilibre", role: "dps" },
  { key: "druid/restoration", classToken: "DRUID", label: "Restauration", role: "heal" },
];

export const ROLE_LABELS: Readonly<Record<BisRole, string>> = { dps: "Dégâts", tank: "Tank", heal: "Soins" };

/** Spécialisations d'une classe, dans l'ordre du jeu. */
export const specsForClass = (classToken: string | null): BisSpec[] => BIS_SPECS.filter((spec) => spec.classToken === classToken);

export const findSpec = (key: string | null | undefined): BisSpec | undefined => BIS_SPECS.find((spec) => spec.key === key);

/** Clé du guide de raid d'Onyxia, dont la section « Loot » liste le butin. */
export const ONYXIA_LOOT_KEY = "raid/onyxias-lair";

const WOWHEAD = "https://www.wowhead.com/forever/guide";

/** Adresse du guide chez Wowhead : celui d'une spécialisation, ou le guide du repaire d'Onyxia. */
export function guideUrl(key: string): string {
  return key === ONYXIA_LOOT_KEY ? `${WOWHEAD}/raids/onyxias-lair-overview` : `${WOWHEAD}/classes/${key}/bis-gear`;
}

/** Clé connue : une spécialisation de la liste, ou le guide d'Onyxia. Rien d'autre n'est demandé à Wowhead. */
export const isGuideKey = (key: string) => key === ONYXIA_LOOT_KEY || findSpec(key) !== undefined;
