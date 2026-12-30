import { CLASS_IDS } from "../gear";
import { CLASS_LABELS, formatMoney } from "../format";

// Lecture des guides de Wowhead pour WoW Forever. Une page de guide porte son texte en balises de
// Wowhead (« [h3 toc="Head"] », « [table] », « [item=12640] ») dans un appel WH.markup.printHtml,
// et les noms des objets, PNJ, quêtes et zones qu'il cite dans des appels WH.Gatherer.addData. Les
// guides « Best in Slot » rangent chaque emplacement sous un titre, avec une table Rang · Objet ·
// Source dont la première ligne est le meilleur choix. Fonctions pures : la lecture réseau est dans
// store.ts.

/** Emplacements de la page Équipement (lib/dashboard/gear-planner.ts), dans l'ordre de la fiche du jeu. */
export const SLOT_ORDER = ["tete", "cou", "epaules", "dos", "torse", "poignets", "mains", "taille", "jambes", "pieds", "doigts", "bijoux", "arme", "main-gauche", "distance"] as const;
export type GearSlotId = (typeof SLOT_ORDER)[number];

/** Nom, qualité, icône et emplacement (InventoryType) d'un objet, tels que Wowhead les donne, en anglais. */
export type BisItemInfo = { name: string; quality: number | null; icon: string | null; inventoryType: number | null };

/** Contenu d'où vient un objet : le repaire d'Onyxia, un autre raid, ou rien de tel (donjon, quête, métier…). */
export type BisContent = "onyxia" | "raid" | null;

/** Un objet d'une ligne ; deux quand l'Alliance et la Horde ont chacune le leur. */
export type BisVariant = { itemId: number; side: "Alliance" | "Horde" | null };

export type BisLink = { type: RefType; id: number };

/** Une ligne d'une table : son rang (« BiS », « Très bon »), l'objet, sa source, et le raid d'où il vient. */
export type BisOption = {
  rank: string;
  variants: BisVariant[];
  /** Précision écrite à côté de l'objet (« +1% Hit », suffixe aléatoire), ou null. */
  note: string | null;
  source: string;
  /** Première référence de la source (PNJ, quête, métier…), pour un lien vers Wowhead. */
  link: BisLink | null;
  content: BisContent;
  /** Nom du raid quand content n'est pas null. */
  raid: string | null;
};

/** Une table du guide : un emplacement (deux places pour les anneaux et les bijoux), ou un type d'arme. */
export type BisSection = { id: string; label: string; slot: GearSlotId; count: 1 | 2; types: readonly number[]; options: BisOption[] };

export type BisGuide = {
  title: string | null;
  /** Dernière mise à jour du guide chez Wowhead (ISO 8601), ou null. */
  modifiedAt: string | null;
  sections: BisSection[];
  /** Objets cités par les tables, sous leur identifiant. */
  items: Record<string, BisItemInfo>;
  /** Titres de section ignorés (ensembles, enchantements…), pour le journal. */
  skipped: string[];
};

/** Butin d'un raid tel qu'un guide de raid le liste, sans classement. */
export type RaidLoot = { title: string | null; modifiedAt: string | null; itemIds: number[]; items: Record<string, BisItemInfo> };

export type RefType = "npc" | "object" | "item" | "quest" | "spell" | "zone" | "faction" | "skill" | "currency";

const MAX_SECTIONS = 40;
const MAX_OPTIONS = 40;
const MAX_VARIANTS = 4;
const MAX_TEXT = 240;
const MAX_ITEM_ID = 2_147_483_647;

// ---------------------------------------------------------------------------
// Page : texte du guide et noms cités
// ---------------------------------------------------------------------------

/**
 * Texte du guide : l'argument de WH.markup.printHtml, une chaîne JavaScript. Le plus long quand la
 * page en a plusieurs ; null quand aucun n'est lisible.
 */
export function guideMarkup(html: string): string | null {
  let best: string | null = null;
  for (const match of html.matchAll(/WH\.markup\.printHtml\("/g)) {
    const start = match.index + match[0].length;
    let end = start;
    while (end < html.length && html[end] !== '"') end += html[end] === "\\" ? 2 : 1;
    if (end >= html.length) continue;
    let text: string;
    try {
      // Échappements de JavaScript : ceux de JSON, plus l'apostrophe.
      text = JSON.parse(`"${html.slice(start, end).replace(/(?<!\\)\\'/g, "'")}"`) as string;
    } catch {
      continue;
    }
    if (best === null || text.length > best.length) best = text;
  }
  return best;
}

/** side : faction d'une quête (_side 1 Alliance, 2 Horde) ; null pour les deux ou sans objet. */
type GathererEntry = { name: string; quality: number | null; icon: string | null; inventoryType: number | null; side: "Alliance" | "Horde" | null };
export type Gatherer = Record<RefType, Map<number, GathererEntry>>;

const GATHERER_TYPES: Readonly<Record<string, RefType>> = { 1: "npc", 2: "object", 3: "item", 5: "quest", 6: "spell", 7: "zone", 8: "faction", 15: "skill", 17: "currency" };

const cleanName = (value: unknown) => (typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, 200) : null);
const smallNumber = (value: unknown, max: number) => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max ? value : null);

/** Noms anglais des objets, PNJ, quêtes, zones… que la page cite (WH.Gatherer.addData). */
export function readGatherer(html: string): Gatherer {
  const gatherer = Object.fromEntries(Object.values(GATHERER_TYPES).map((type) => [type, new Map()])) as Gatherer;
  for (const match of html.matchAll(/WH\.Gatherer\.addData\((\d+),\s*\d+,\s*(\{[\s\S]*?\})\);/g)) {
    const type = GATHERER_TYPES[match[1]];
    if (!type) continue;
    let data: unknown;
    try {
      data = JSON.parse(match[2]);
    } catch {
      continue;
    }
    if (typeof data !== "object" || data === null) continue;
    for (const [key, value] of Object.entries(data as Record<string, Record<string, unknown>>)) {
      if (!/^\d{1,10}$/.test(key) || Number(key) > MAX_ITEM_ID || typeof value !== "object" || value === null) continue;
      const name = cleanName(value.name_enus);
      if (name === null) continue;
      const icon = typeof value.icon === "string" && /^[a-z0-9_-]{1,100}$/i.test(value.icon) ? value.icon.toLowerCase() : null;
      const equip = value.jsonequip as Record<string, unknown> | undefined;
      gatherer[type].set(Number(key), {
        name,
        quality: smallNumber(value.quality, 9),
        icon,
        inventoryType: typeof equip === "object" && equip !== null ? smallNumber(equip.slotbak, 99) : null,
        side: value._side === 1 ? "Alliance" : value._side === 2 ? "Horde" : null,
      });
    }
  }
  return gatherer;
}

/** Titre de la page sans « - Wowhead », et date de mise à jour (dateModified des métadonnées). */
export function guideMeta(html: string): { title: string | null; modifiedAt: string | null } {
  const title = /<title>([^<]{1,300})<\/title>/.exec(html)?.[1]?.replace(/\s*-\s*Wowhead\s*$/, "").trim() ?? null;
  const modified = /"dateModified"\s*:\s*"([^"]{1,40})"/.exec(html)?.[1];
  const date = modified === undefined ? Number.NaN : Date.parse(modified);
  return { title: title === "" ? null : decodeEntities(title ?? ""), modifiedAt: Number.isNaN(date) ? null : new Date(date).toISOString() };
}

const decodeEntities = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|#39|apos);/g, (entity) => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'" })[entity] ?? entity);

// ---------------------------------------------------------------------------
// Texte : balises remplacées par des noms, mots courants traduits
// ---------------------------------------------------------------------------

const UNKNOWN_LABELS: Readonly<Record<RefType, string>> = {
  npc: "PNJ",
  object: "objet du décor",
  item: "objet",
  quest: "quête",
  spell: "sort",
  zone: "zone",
  faction: "faction",
  skill: "métier",
  currency: "monnaie",
};

// Mots que les guides emploient pour décrire une source, traduits hors des balises seulement.
const PHRASES: readonly (readonly [RegExp, string])[] = [
  [/\b(?:bo[ep]\s+)?world\s+(?:drop|bo[ep])\b|\bbo[ep]\s+world\s+drop\b/gi, "butin du monde"],
  [/\btier\s+0\.5\s+quest\s*(?:line|chain)\b/gi, "chaîne de quêtes du palier 0.5"],
  [/\bquest\s*(?:line|chain)\b/gi, "chaîne de quêtes"],
  [/\bquests?\b/gi, "quête"],
  [/\bvendor\b/gi, "marchand"],
  [/\bexalted\s+with\b/gi, "exalté auprès de"],
  [/\brevered\s+with\b/gi, "révéré auprès de"],
  [/\bhonored\s+with\b/gi, "honoré auprès de"],
  [/\bfriendly\s+with\b/gi, "amical auprès de"],
  [/\bexalted\b/gi, "exalté"],
  [/\brevered\b/gi, "révéré"],
  [/\bhonored\b/gi, "honoré"],
  [/\bcrafted\b/gi, "artisanat"],
  [/\brandom\s+suffix\b/gi, "suffixe aléatoire"],
  [/\bdrops?\s+from\b/gi, "sur"],
  [/\s+or\s+/g, " ou "],
];

const translate = (text: string) => PHRASES.reduce((current, [pattern, replacement]) => current.replace(pattern, replacement), text);

/**
 * Texte lisible d'un passage balisé : chaque référence devient son nom (anglais, celui de Wowhead),
 * les montants deviennent « 100 po », les mots courants sont traduits, les autres balises tombent.
 */
export function renderText(markup: string, gatherer: Gatherer): string {
  // Balises de mise en forme ôtées d'abord : « [color=exalted]Exalted[/color] with » se traduit d'un bloc.
  const translated = markup
    .replace(/\[\/?(?:color|b|i|u|s|small|pad|center)(?:=[^\]]*)?\]/gi, " ")
    .split(/(\[[^\]]*\])/)
    .map((part, index) => (index % 2 === 1 ? part : translate(part)))
    .join("");
  // Une quête d'une seule faction la porte déjà : les marques posées autour, parfois au hasard, tombent.
  const questSides = [...markup.matchAll(/\[quest=(\d{1,10})/gi)].some((match) => gatherer.quest.get(Number(match[1]))?.side);
  const text = (questSides ? translated.replace(/\[icon name=side_(?:alliance|horde)\](?:\[\/icon\])?/gi, " ") : translated)
    // Marque de faction devant ou derrière un nom selon les guides : toujours derrière, « (Horde) ».
    // Collée à un nom qui la précède, elle reste à sa place ; sinon elle passe derrière le nom qui suit.
    .replace(
      /(?<!\[(?:npc|object|item|quest|spell|zone|faction|skill|currency)=\d{1,10}[^\]]*\]\s*)\[icon name=side_(alliance|horde)\](?:\[\/icon\])?\s*(\[(?:npc|object|item|quest|spell|zone|faction|skill|currency)=\d{1,10}[^\]]*\])/gi,
      "$2[icon name=side_$1][/icon]",
    )
    .replace(/\[icon name=side_(alliance|horde)\]\s*(?:\[\/icon\])?/gi, (_, side: string) => (side.toLowerCase() === "alliance" ? " (Alliance) " : " (Horde) "))
    .replace(/\[(npc|object|item|quest|spell|zone|faction|skill|currency)=(\d{1,10})[^\]]*\]/gi, (_, type: string, id: string) => {
      const kind = type.toLowerCase() as RefType;
      const entry = gatherer[kind].get(Number(id));
      if (!entry) return `${UNKNOWN_LABELS[kind]} n° ${id}`;
      // Une quête existe souvent en deux versions du même nom : « Saving the Best for Last (Alliance) & … (Horde) ».
      return kind === "quest" && entry.side ? `${entry.name} (${entry.side})` : entry.name;
    })
    .replace(/\[money=(\d{1,12})\]/gi, (_, copper: string) => (Number(copper) % 10_000 === 0 ? `${Number(copper) / 10_000} po` : formatMoney(Number(copper))))
    .replace(/\[class=(\d{1,2})\]/gi, (_, id: string) => {
      const token = Object.keys(CLASS_IDS).find((candidate) => CLASS_IDS[candidate] === Number(id));
      return token ? (CLASS_LABELS[token] ?? token) : "";
    })
    .replace(/\[\/?[a-z][^\]]*\]/gi, " ");
  return decodeEntities(text)
    .replace(/\((Alliance|Horde)\)(?:\s*\(\1\))+/g, "($1)")
    // Une ligne par possibilité dans une case : « For The Horde! (Horde) · General Drakkisath's Demise (Alliance) ».
    .replace(/[^\S\n]*\n\s*/g, " · ")
    .replace(/\s+/g, " ")
    .replace(/(?:\s*·)+\s*/g, " · ")
    .replace(/^[\s·]+|[\s·]+$/g, "")
    .replace(/\(\s+/g, "(")
    .replace(/\s+([),.])/g, "$1")
    .replace(/\(\)/g, "")
    .trim()
    .slice(0, MAX_TEXT);
}

const RANKS: readonly (readonly [RegExp, string])[] = [
  [/^bis\b/i, "BiS"],
  [/^great\b/i, "Très bon"],
  [/^good\b/i, "Bon"],
  [/^ok(?:ay)?\b/i, "Correct"],
  [/^option(?:al)?\b/i, "Option"],
  [/^alt(?:ernative)?\b/i, "Alternative"],
  [/^best\b/i, "Meilleur"],
];

/** Rang d'une ligne, son premier mot traduit : « Great with 2-set » devient « Très bon with 2-set ». */
export function rankLabel(text: string): string {
  const trimmed = text.trim();
  for (const [pattern, label] of RANKS) if (pattern.test(trimmed)) return `${label}${trimmed.replace(pattern, "")}`.slice(0, 60);
  return trimmed.slice(0, 60);
}

// ---------------------------------------------------------------------------
// Sections : titres reconnus comme emplacements
// ---------------------------------------------------------------------------

type SectionRule = { pattern: RegExp; id: string; label: string; slot: GearSlotId; count?: 2; types: readonly number[] };

const SECTION_RULES: readonly SectionRule[] = [
  { pattern: /^(?:heads?|helms?|helmets?)$/, id: "tete", label: "Tête", slot: "tete", types: [1] },
  { pattern: /^(?:necks?|necklaces?|amulets?)$/, id: "cou", label: "Cou", slot: "cou", types: [2] },
  { pattern: /^shoulders?$/, id: "epaules", label: "Épaules", slot: "epaules", types: [3] },
  { pattern: /^(?:backs?|cloaks?|capes?)$/, id: "dos", label: "Dos", slot: "dos", types: [16] },
  { pattern: /^(?:chests?|robes?)$/, id: "torse", label: "Torse", slot: "torse", types: [5, 20] },
  { pattern: /^(?:wrists?|bracers?)$/, id: "poignets", label: "Poignets", slot: "poignets", types: [9] },
  { pattern: /^(?:hands?|gloves?)$/, id: "mains", label: "Mains", slot: "mains", types: [10] },
  { pattern: /^(?:waists?|belts?)$/, id: "taille", label: "Taille", slot: "taille", types: [6] },
  { pattern: /^(?:legs?|pants)$/, id: "jambes", label: "Jambes", slot: "jambes", types: [7] },
  { pattern: /^(?:feet|boots?)$/, id: "pieds", label: "Pieds", slot: "pieds", types: [8] },
  { pattern: /^rings?$/, id: "doigts", label: "Doigts", slot: "doigts", count: 2, types: [11] },
  { pattern: /^trinkets?$/, id: "bijoux", label: "Bijoux", slot: "bijoux", count: 2, types: [12] },
  { pattern: /^(?:2h|two ?hand(?:ed)?)(?: weapons?)?$/, id: "deux-mains", label: "Deux mains", slot: "arme", types: [17] },
  { pattern: /^1h slow(?: weapons?)?$/, id: "une-main-lente", label: "Une main lente", slot: "arme", types: [13, 21] },
  { pattern: /^(?:1h )?daggers?(?: weapons?)?$|^1h dagger(?: weapons?)?$/, id: "dagues", label: "Dagues", slot: "arme", types: [13, 21] },
  { pattern: /^(?:1h|one ?hand(?:ed)?|main ?hand)(?: weapons?)?$/, id: "une-main", label: "Une main", slot: "arme", types: [13, 21] },
  { pattern: /^weapons?$/, id: "armes", label: "Armes", slot: "arme", types: [13, 17, 21] },
  { pattern: /^off ?hands?(?: weapons?)?$/, id: "main-gauche", label: "Main gauche", slot: "main-gauche", types: [13, 14, 22, 23] },
  { pattern: /^shields?$/, id: "bouclier", label: "Bouclier", slot: "main-gauche", types: [14] },
  { pattern: /^wands?$/, id: "baguette", label: "Baguette", slot: "distance", types: [26] },
  { pattern: /^ranged(?: weapons?)?$/, id: "distance", label: "À distance", slot: "distance", types: [15, 25, 26] },
  { pattern: /^(?:idols?|librams?|relics?|totems?)$/, id: "relique", label: "Relique", slot: "distance", types: [28] },
];

/** Reliques à la place d'une arme à distance. */
const RELIC_CLASSES = new Set(["PALADIN", "DRUID", "SHAMAN"]);

const normalizeToc = (toc: string) => toc.toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();

/**
 * Emplacement d'un titre de section (« Rings », « 2H Weapons », « Off Hands »), ou null. Une
 * section « Idols » d'une classe sans relique (le mage) range des baguettes : elle devient « À distance ».
 */
export function sectionSlot(toc: string, classToken: string): Omit<BisSection, "options"> | null {
  const rule = SECTION_RULES.find((candidate) => candidate.pattern.test(normalizeToc(toc)));
  if (!rule) return null;
  if (rule.id === "relique" && !RELIC_CLASSES.has(classToken)) return { id: "distance", label: "À distance", slot: "distance", count: 1, types: [15, 25, 26, 28] };
  return { id: rule.id, label: rule.label, slot: rule.slot, count: rule.count ?? 1, types: rule.types };
}

type Block = { level: number; toc: string; content: string };

/** Le texte découpé à chaque titre de niveau 2 ou 3 ; les titres de niveau 4 restent dans leur section. */
export function headingBlocks(markup: string): Block[] {
  const headings = [...markup.matchAll(/\[h([23])([^\]]*)\]([\s\S]*?)\[\/h\1\]/g)];
  return headings.map((heading, index) => {
    const attributes = heading[2];
    const toc = /toc="([^"]{0,100})"/.exec(attributes)?.[1] ?? /toc=([^\s\]]{1,100})/.exec(attributes)?.[1] ?? heading[3].replace(/\[[^\]]*\]/g, "");
    const start = heading.index + heading[0].length;
    const end = index + 1 < headings.length ? headings[index + 1].index : markup.length;
    return { level: Number(heading[1]), toc: toc.trim(), content: markup.slice(start, end) };
  });
}

// ---------------------------------------------------------------------------
// Lignes des tables
// ---------------------------------------------------------------------------

const ROW = /\[tr[^\]]*\]([\s\S]*?)\[\/tr\]/g;
const CELL = /\[td[^\]]*\]([\s\S]*?)\[\/td\]/g;
const ITEM_REF = /\[item=(\d{1,10})[^\]]*\]/;

/** Objets d'une case : un par faction quand l'Alliance et la Horde ont chacune le leur. */
function readVariants(cell: string): BisVariant[] {
  const variants: BisVariant[] = [];
  let side: BisVariant["side"] = null;
  for (const token of cell.matchAll(/\[icon name=side_(alliance|horde)\]|\[item=(\d{1,10})[^\]]*\]/gi)) {
    if (token[1]) {
      side = token[1].toLowerCase() === "alliance" ? "Alliance" : "Horde";
      continue;
    }
    const itemId = Number(token[2]);
    if (itemId < 1 || itemId > MAX_ITEM_ID || variants.some((variant) => variant.itemId === itemId)) continue;
    variants.push({ itemId, side });
    if (variants.length >= MAX_VARIANTS) break;
  }
  return variants;
}

const RAID_ZONES: ReadonlyMap<number, string> = new Map([
  [2717, "Cœur du Magma"],
  [2677, "Repaire de l'Aile noire"],
  [1977, "Zul'Gurub"],
  [3429, "Ruines d'Ahn'Qiraj"],
  [3428, "Temple d'Ahn'Qiraj"],
  [3456, "Naxxramas"],
]);
export const ONYXIA_NPC = 10184;
export const ONYXIA_ZONE = 2159;
export const ONYXIA_LABEL = "Repaire d'Onyxia";
// Raids de WoW Forever dont Wowhead ne cite encore ni la zone ni les boss (2026-12-10) : reconnus à leur nom.
const RAID_NAMES = /\b(barrow deeps|hyjal summit|molten core|blackwing lair|zul'gurub|ahn'qiraj|naxxramas)\b/i;

/** Raid d'où vient une source : par le PNJ ou la zone cités, sinon par un nom de raid écrit dans le texte. */
export function sourceContent(markup: string, text: string): { content: BisContent; raid: string | null } {
  const refs = [...markup.matchAll(/\[(npc|zone)=(\d{1,10})/gi)].map((ref) => ({ type: ref[1].toLowerCase(), id: Number(ref[2]) }));
  if (refs.some((ref) => (ref.type === "npc" && ref.id === ONYXIA_NPC) || (ref.type === "zone" && ref.id === ONYXIA_ZONE)) || /onyxia/i.test(text)) {
    return { content: "onyxia", raid: ONYXIA_LABEL };
  }
  const zone = refs.find((ref) => ref.type === "zone" && RAID_ZONES.has(ref.id));
  if (zone) return { content: "raid", raid: RAID_ZONES.get(zone.id) ?? null };
  const named = RAID_NAMES.exec(text);
  return named ? { content: "raid", raid: named[1] } : { content: null, raid: null };
}

// Le sort d'artisanat passe avant les composants qu'il demande.
const LINK_ORDER: readonly RefType[] = ["npc", "quest", "spell", "skill", "item", "faction", "currency", "object", "zone"];

function firstLink(markup: string): BisLink | null {
  const refs = [...markup.matchAll(/\[(npc|object|item|quest|spell|zone|faction|skill|currency)=(\d{1,10})/gi)].map((ref) => ({
    type: ref[1].toLowerCase() as RefType,
    id: Number(ref[2]),
  }));
  for (const type of LINK_ORDER) {
    const ref = refs.find((candidate) => candidate.type === type);
    if (ref) return ref;
  }
  return null;
}

/** Une ligne de table ; null pour un en-tête ou une ligne sans objet. */
export function parseRow(row: string, gatherer: Gatherer): BisOption | null {
  const cells = [...row.matchAll(CELL)].map((cell) => cell[1]);
  const itemCell = cells.findIndex((cell) => ITEM_REF.test(cell));
  if (itemCell < 0) return null;
  const variants = readVariants(cells[itemCell]);
  if (variants.length === 0) return null;
  const sourceMarkup = cells.slice(itemCell + 1).join(" · ");
  const source = renderText(sourceMarkup, gatherer);
  // Précision à côté de l'objet, sans les objets ni les marques de faction.
  const note = renderText(cells[itemCell].replace(/\[icon[^\]]*\](?:\[\/icon\])?/gi, " ").replace(/\[item=\d{1,10}[^\]]*\]/gi, " "), gatherer)
    .replace(/^[\s\-–/|,:]+|[\s\-–/|,:]+$/g, "")
    .replace(/^(?:ou|or)$/i, "");
  return {
    rank: rankLabel(renderText(cells.slice(0, itemCell).join(" "), gatherer)),
    variants,
    note: note === "" ? null : note.slice(0, 80),
    source,
    link: firstLink(sourceMarkup),
    ...sourceContent(sourceMarkup, source),
  };
}

const itemInfo = (gatherer: Gatherer, itemId: number): BisItemInfo | null => {
  const entry = gatherer.item.get(itemId);
  return entry ? { name: entry.name, quality: entry.quality, icon: entry.icon, inventoryType: entry.inventoryType } : null;
};

/**
 * Guide « Best in Slot » d'une classe : une section par emplacement reconnu, les lignes dans
 * l'ordre du guide (la première est le meilleur choix), rangées dans l'ordre de la fiche du jeu.
 */
export function parseBisGuide(html: string, classToken: string): BisGuide | null {
  const markup = guideMarkup(html);
  if (markup === null) return null;
  const gatherer = readGatherer(html);
  const byId = new Map<string, BisSection>();
  const skipped: string[] = [];
  for (const block of headingBlocks(markup)) {
    const slot = sectionSlot(block.toc, classToken);
    const options = [...block.content.matchAll(ROW)].flatMap((row) => parseRow(row[1], gatherer) ?? []);
    if (!slot) {
      if (options.length > 0 && skipped.length < MAX_SECTIONS) skipped.push(block.toc.slice(0, 60));
      continue;
    }
    if (options.length === 0) continue;
    const section = byId.get(slot.id);
    if (section) section.options.push(...options);
    else if (byId.size < MAX_SECTIONS) byId.set(slot.id, { ...slot, options });
  }
  const sections = [...byId.values()]
    .map((section) => ({ ...section, options: section.options.slice(0, MAX_OPTIONS) }))
    // Tri stable : les armes gardent l'ordre du guide.
    .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
  const items: Record<string, BisItemInfo> = {};
  for (const section of sections) {
    for (const option of section.options) {
      for (const variant of option.variants) {
        const info = itemInfo(gatherer, variant.itemId);
        if (info) items[String(variant.itemId)] = info;
      }
    }
  }
  return { ...guideMeta(html), sections, items, skipped };
}

/**
 * Butin d'un guide de raid : les objets des onglets ou des tables de la section « Loot » et de ses
 * sous-titres (« Onyxia Loot Table ») ; les
 * objets cités dans les phrases (tête d'Onyxia, sac, composants) n'en font pas partie.
 */
export function parseRaidLoot(html: string): RaidLoot | null {
  const markup = guideMarkup(html);
  if (markup === null) return null;
  const gatherer = readGatherer(html);
  const blocks = headingBlocks(markup);
  const start = blocks.findIndex((candidate) => /^loot\b/i.test(candidate.toc));
  if (start === -1) return null;
  const after = blocks.slice(start + 1);
  const next = after.findIndex((candidate) => candidate.level <= blocks[start].level);
  const content = [blocks[start], ...(next === -1 ? after : after.slice(0, next))].map((block) => block.content).join("\n");
  const parts = [...content.matchAll(/\[tabs[^\]]*\][\s\S]*?\[\/tabs\]|\[table[^\]]*\][\s\S]*?\[\/table\]|\[grid[^\]]*\][\s\S]*?\[\/grid\]/g)].map((part) => part[0]);
  const ids: number[] = [];
  for (const part of parts) {
    for (const ref of part.matchAll(/\[item=(\d{1,10})[^\]]*\]/g)) {
      const itemId = Number(ref[1]);
      if (itemId >= 1 && itemId <= MAX_ITEM_ID && !ids.includes(itemId)) ids.push(itemId);
    }
  }
  if (ids.length === 0) return null;
  const items: Record<string, BisItemInfo> = {};
  for (const itemId of ids) {
    const info = itemInfo(gatherer, itemId);
    if (info) items[String(itemId)] = info;
  }
  return { ...guideMeta(html), itemIds: ids.slice(0, 200), items };
}
