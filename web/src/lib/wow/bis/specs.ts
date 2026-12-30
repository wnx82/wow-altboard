// Spécialisations du BiS niveau 60 : les 30 dont wowtbc.gg publie les listes BiS et pré-BiS pour WoW
// Forever (relevé le 2026-12-30), dont 26 ont aussi un guide « Best in Slot » chez Wowhead (relevé le
// 2026-12-10), à l'adresse /forever/guide/classes/<classe>/<spé>/bis-gear. Les quatre autres n'ont que
// les listes : le druide farouche, le chasseur Survie en mêlée et le paladin Sacré offensif.

export type BisRole = "dps" | "tank" | "heal";

/**
 * Une spécialisation : sa clé (chemin du guide chez Wowhead quand il existe), sa classe, son nom en
 * jeu, son adresse chez wowtbc.gg, et si Wowhead en publie un guide.
 */
export type BisSpec = { key: string; classToken: string; label: string; role: BisRole; wowtbc: string; wowhead: boolean };

export const BIS_SPECS: readonly BisSpec[] = [
  { key: "warrior/arms", classToken: "WARRIOR", label: "Armes", role: "dps", wowtbc: "arms-warrior", wowhead: true },
  { key: "warrior/fury", classToken: "WARRIOR", label: "Fureur", role: "dps", wowtbc: "fury-warrior", wowhead: true },
  { key: "warrior/protection", classToken: "WARRIOR", label: "Protection", role: "tank", wowtbc: "protection-warrior", wowhead: true },
  { key: "paladin/holy", classToken: "PALADIN", label: "Sacré", role: "heal", wowtbc: "holy-paladin", wowhead: true },
  { key: "paladin/protection", classToken: "PALADIN", label: "Protection", role: "tank", wowtbc: "protection-paladin", wowhead: true },
  { key: "paladin/retribution", classToken: "PALADIN", label: "Vindicte", role: "dps", wowtbc: "retribution-paladin", wowhead: true },
  { key: "paladin/shockadin", classToken: "PALADIN", label: "Sacré offensif (« shockadin »)", role: "dps", wowtbc: "shockadin-paladin", wowhead: false },
  { key: "hunter/beast-mastery", classToken: "HUNTER", label: "Maîtrise des bêtes", role: "dps", wowtbc: "beast-mastery-hunter", wowhead: true },
  { key: "hunter/marksmanship", classToken: "HUNTER", label: "Précision", role: "dps", wowtbc: "marksmanship-hunter", wowhead: true },
  { key: "hunter/survival", classToken: "HUNTER", label: "Survie", role: "dps", wowtbc: "survival-hunter", wowhead: true },
  { key: "hunter/survival-melee", classToken: "HUNTER", label: "Survie en mêlée", role: "dps", wowtbc: "survival-melee-hunter", wowhead: false },
  { key: "rogue/assassination", classToken: "ROGUE", label: "Assassinat", role: "dps", wowtbc: "assassination-rogue", wowhead: true },
  { key: "rogue/combat", classToken: "ROGUE", label: "Combat", role: "dps", wowtbc: "combat-rogue", wowhead: true },
  { key: "rogue/subtlety", classToken: "ROGUE", label: "Finesse", role: "dps", wowtbc: "subtlety-rogue", wowhead: true },
  { key: "priest/discipline", classToken: "PRIEST", label: "Discipline", role: "heal", wowtbc: "discipline-priest", wowhead: true },
  { key: "priest/holy", classToken: "PRIEST", label: "Sacré", role: "heal", wowtbc: "holy-priest", wowhead: true },
  { key: "priest/shadow", classToken: "PRIEST", label: "Ombre", role: "dps", wowtbc: "shadow-priest", wowhead: true },
  { key: "shaman/elemental", classToken: "SHAMAN", label: "Élémentaire", role: "dps", wowtbc: "elemental-shaman", wowhead: true },
  { key: "shaman/enhancement", classToken: "SHAMAN", label: "Amélioration", role: "dps", wowtbc: "enhancement-shaman", wowhead: true },
  { key: "shaman/restoration", classToken: "SHAMAN", label: "Restauration", role: "heal", wowtbc: "restoration-shaman", wowhead: true },
  { key: "mage/arcane", classToken: "MAGE", label: "Arcanes", role: "dps", wowtbc: "arcane-mage", wowhead: true },
  { key: "mage/fire", classToken: "MAGE", label: "Feu", role: "dps", wowtbc: "fire-mage", wowhead: true },
  { key: "mage/frost", classToken: "MAGE", label: "Givre", role: "dps", wowtbc: "frost-mage", wowhead: true },
  { key: "warlock/affliction", classToken: "WARLOCK", label: "Affliction", role: "dps", wowtbc: "affliction-warlock", wowhead: true },
  { key: "warlock/demonology", classToken: "WARLOCK", label: "Démonologie", role: "dps", wowtbc: "demonology-warlock", wowhead: true },
  { key: "warlock/destruction", classToken: "WARLOCK", label: "Destruction", role: "dps", wowtbc: "destruction-warlock", wowhead: true },
  { key: "druid/balance", classToken: "DRUID", label: "Équilibre", role: "dps", wowtbc: "balance-druid", wowhead: true },
  { key: "druid/feral-dps", classToken: "DRUID", label: "Farouche (félin)", role: "dps", wowtbc: "feral-dps-druid", wowhead: false },
  { key: "druid/feral-tank", classToken: "DRUID", label: "Farouche (ours)", role: "tank", wowtbc: "feral-tank-druid", wowhead: false },
  { key: "druid/restoration", classToken: "DRUID", label: "Restauration", role: "heal", wowtbc: "restoration-druid", wowhead: true },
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

/** Clé connue : une spécialisation qui a un guide, ou le guide d'Onyxia. Rien d'autre n'est demandé à Wowhead. */
export const isGuideKey = (key: string) => key === ONYXIA_LOOT_KEY || findSpec(key)?.wowhead === true;

/** Clé des listes de wowtbc.gg d'une spécialisation, dans la même table que les guides. */
export const listKey = (spec: BisSpec) => `wowtbc/${spec.wowtbc}`;

const WOWTBC = "https://wowtbc.gg";

/** Page des listes d'une spécialisation, pour un lien ; et les données que cette page charge. */
export const listPageUrl = (spec: BisSpec) => `${WOWTBC}/warcraftforever/bis-list/${spec.wowtbc}/`;
export const listDataUrl = (spec: BisSpec) => `${WOWTBC}/page-data/warcraftforever/bis-list/${spec.wowtbc}/page-data.json`;
