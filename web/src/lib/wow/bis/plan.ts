import type { Holding } from "@/lib/dashboard/inventory-view";
import { boundToHolder, canUse, type GearSpec } from "../gear";
import { type BisGuide, type BisOption, type BisSection, ONYXIA_LABEL, type RaidLoot } from "./guide";

// BiS niveau 60 d'un personnage : pour chaque table du guide de sa spécialisation, le meilleur
// objet selon le contenu retenu (sans raid, avec Onyxia, tous les raids), et où il est : porté, dans
// ses sacs ou sa banque, chez un autre personnage, ou à obtenir. Fonctions pures.

export const CONTENT_FILTERS = [
  { value: "tous", label: "Tous les raids", hint: "Le guide tel quel : le meilleur objet, d'où qu'il vienne." },
  { value: "onyxia", label: "Avec Onyxia", hint: "Donjons, quêtes, métiers, réputations, et le repaire d'Onyxia." },
  { value: "sans-raid", label: "Sans raid", hint: "Seulement ce qui s'obtient hors raid." },
] as const;
export type ContentFilter = (typeof CONTENT_FILTERS)[number]["value"];
export const DEFAULT_CONTENT: ContentFilter = "tous";
export const readContent = (value: string | null | undefined): ContentFilter => CONTENT_FILTERS.find((filter) => filter.value === value)?.value ?? DEFAULT_CONTENT;

/**
 * Où est un objet : porté ; chez ce personnage (sacs, banque, courrier, en vente) ; chez un autre
 * personnage ou en banque de guilde et transférable ; chez un autre personnage mais lié à lui ; nulle part.
 */
export type BisStatus =
  | { kind: "equipped" }
  | { kind: "held"; holding: Holding }
  | { kind: "transfer"; holding: Holding }
  | { kind: "bound"; holding: Holding }
  | { kind: "missing" };

/** Un objet proposé : la ligne du guide (null pour le butin d'Onyxia, que le guide ne classe pas) et où il est. */
export type BisEntry = { itemId: number; option: BisOption | null; status: BisStatus; content: BisOption["content"]; raid: string | null };

export type BisRow = {
  section: BisSection;
  /** Les meilleurs objets retenus : un, ou deux pour les anneaux et les bijoux. */
  picks: BisEntry[];
  /** Quand un meilleur objet est à obtenir (ou lié à un autre) : les mieux classés que le personnage a déjà (porté, gardé ou transférable). */
  owned: BisEntry[];
  /** Toutes les lignes retenues, dans l'ordre du guide, les meilleures comprises. */
  options: BisEntry[];
  /** Butin d'Onyxia que la classe peut porter à cet emplacement, absent du guide : à comparer, non classé. */
  loot: BisEntry[];
  /** Lignes écartées par le filtre de contenu. */
  hidden: number;
};

export type BisCounts = { picks: number; equipped: number; held: number; transfer: number; missing: number };
export type BisPlan = { rows: BisRow[]; counts: BisCounts };

export type BisInput = {
  guide: BisGuide;
  loot: RaidLoot | null;
  character: { id: number; classToken: string; faction: string | null };
  /** Identifiants des objets portés. */
  equipped: readonly number[];
  /** Exemplaires détenus par tous les personnages et les banques de guilde. */
  holdings: readonly Holding[];
  /** Caractéristiques des objets (item_specs) : liaison, classes et emplacement ; absent quand l'objet n'y est pas. */
  specs: ReadonlyMap<number, GearSpec>;
  content: ContentFilter;
  now: Date;
};

/** Identifiant de base d'une clé d'inventaire (« 1234 », « 1234:567 » avec un suffixe aléatoire), ou null. */
export function baseItemId(itemKey: string): number | null {
  const match = /^(\d{1,10})(?::\d{1,7})?$/.exec(itemKey);
  return match ? Number(match[1]) : null;
}

const PLACE_RANK: Readonly<Record<string, number>> = { bags: 0, bank: 1, mail: 2, auctions: 3 };
/** Du plus proche au plus lointain : porté, gardé, chez un autre, lié à un autre, à obtenir. */
export const STATUS_RANK: Readonly<Record<BisStatus["kind"], number>> = { equipped: 0, held: 1, transfer: 2, bound: 3, missing: 4 };
export const isOwned = (status: BisStatus) => status.kind === "equipped" || status.kind === "held" || status.kind === "transfer";

const allowed = (content: BisOption["content"], filter: ContentFilter) => content === null || filter === "tous" || (filter === "onyxia" && content === "onyxia");

export type StatusInput = Pick<BisInput, "character" | "equipped" | "holdings" | "specs" | "now">;

/** Où est chaque objet pour ce personnage ; courriers et ventes échus écartés. */
export function statusReader(input: StatusInput): (itemId: number) => BisStatus {
  const { character, now } = input;
  const equipped = new Set(input.equipped);
  const copies = new Map<number, Holding[]>();
  for (const holding of input.holdings) {
    if (holding.kind === "character" && holding.expiresAt !== null && new Date(holding.expiresAt).getTime() <= now.getTime()) continue;
    const id = baseItemId(holding.itemKey);
    if (id === null) continue;
    const list = copies.get(id) ?? [];
    list.push(holding);
    copies.set(id, list);
  }

  return (itemId) => {
    if (equipped.has(itemId)) return { kind: "equipped" };
    const found = copies.get(itemId) ?? [];
    const mine = found
      .filter((holding) => holding.kind === "character" && holding.characterId === character.id)
      .sort((a, b) => (a.kind === "character" && b.kind === "character" ? PLACE_RANK[a.location] - PLACE_RANK[b.location] : 0));
    if (mine.length > 0) return { kind: "held", holding: mine[0] };
    const bound = boundToHolder(input.specs.get(itemId) ?? { bonding: null });
    const others = found.filter((holding) => holding.kind === "guild" || holding.characterId !== character.id);
    // Un objet lié quand ramassé ne quitte pas son détenteur ; en banque de guilde, il ne l'est pas.
    const free = others.find((holding) => !bound || holding.kind === "guild");
    if (free) return { kind: "transfer", holding: free };
    if (others.length > 0) return { kind: "bound", holding: others[0] };
    return { kind: "missing" };
  };
}

/** Ajoute un objet proposé aux compteurs du haut de la section. */
export function countStatus(counts: BisCounts, status: BisStatus) {
  counts.picks += 1;
  if (status.kind === "equipped") counts.equipped += 1;
  else if (status.kind === "held") counts.held += 1;
  else if (status.kind === "transfer") counts.transfer += 1;
  else counts.missing += 1;
}

/** BiS d'un personnage, table par table ; une ligne sans objet pour sa faction est ignorée. */
export function planBis(input: BisInput): BisPlan {
  const { character } = input;
  const lootIds = new Set(input.loot?.itemIds ?? []);
  const statusOf = statusReader(input);

  // Objet d'une ligne pour la faction du personnage : celui qu'il a déjà, sinon le premier.
  const entryOf = (option: BisOption): BisEntry | null => {
    const mine = option.variants.filter((variant) => variant.side === null || character.faction === null || variant.side === character.faction);
    if (mine.length === 0) return null;
    const ranked = mine.map((variant) => ({ itemId: variant.itemId, status: statusOf(variant.itemId) }));
    const best = ranked.reduce((a, b) => (STATUS_RANK[b.status.kind] < STATUS_RANK[a.status.kind] ? b : a));
    // Le guide ne place pas toujours le butin d'Onyxia sous Onyxia : la liste du guide de raid le dit.
    const fromOnyxia = option.content === null && mine.some((variant) => lootIds.has(variant.itemId));
    return {
      itemId: best.itemId,
      option,
      status: best.status,
      content: fromOnyxia ? "onyxia" : option.content,
      raid: fromOnyxia ? ONYXIA_LABEL : option.raid,
    };
  };

  // Un objet du butin n'est proposé qu'à la première table qui l'accepte (une main lente avant dagues).
  const placedLoot = new Set<number>();
  const counts: BisCounts = { picks: 0, equipped: 0, held: 0, transfer: 0, missing: 0 };
  const rows = input.guide.sections.map((section): BisRow => {
    const entries = section.options.flatMap((option) => entryOf(option) ?? []);
    const kept: BisEntry[] = [];
    let hidden = 0;
    for (const entry of entries) {
      if (!allowed(entry.content, input.content)) hidden += 1;
      else if (!kept.some((other) => other.itemId === entry.itemId)) kept.push(entry);
    }
    const picks = kept.slice(0, section.count);
    // Un BiS déjà gardé ou transférable n'appelle pas de solution d'attente.
    const missingPicks = picks.filter((pick) => !isOwned(pick.status)).length;
    const owned = kept.slice(picks.length).filter((entry) => isOwned(entry.status)).slice(0, missingPicks);

    const listed = new Set(section.options.flatMap((option) => option.variants.map((variant) => variant.itemId)));
    const loot =
      input.content === "sans-raid"
        ? []
        : (input.loot?.itemIds ?? []).flatMap((itemId): BisEntry[] => {
            const spec = input.specs.get(itemId);
            const type = spec?.inventoryType ?? input.loot?.items[String(itemId)]?.inventoryType ?? null;
            if (listed.has(itemId) || placedLoot.has(itemId) || !spec || type === null || !section.types.includes(type)) return [];
            if (!canUse(spec, character.classToken, 60)) return [];
            placedLoot.add(itemId);
            return [{ itemId, option: null, status: statusOf(itemId), content: "onyxia", raid: ONYXIA_LABEL }];
          });

    for (const pick of picks) countStatus(counts, pick.status);
    return { section, picks, owned, options: kept, loot, hidden };
  });
  return { rows, counts };
}
