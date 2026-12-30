import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as t from "@/db/schema";
import { type Candidate, collectCandidates, DEFAULT_PLANNER_PLACES, type GearPlannerData, PLANNER_SLOTS } from "@/lib/dashboard/gear-planner";
import type { Fetch } from "@/lib/economy/item-names";
import { type GearSpec, isGear } from "../gear";
import { getItemTooltip, storedTooltips } from "../item-tooltips";
import { loadItemSpecs } from "../item-specs";
import type { OwnedItem } from "./owned";
import { readItemStats } from "./stats";

// Objets possédés que le personnage pourra porter au niveau 60, avec leurs caractéristiques lues
// dans les bulles Wowhead gardées en base. Les bulles manquantes sont lues à part (readOwnedTooltips),
// par une action de la section, jamais pendant le rendu de la page.

export type OwnedData = {
  items: OwnedItem[];
  /** Objet porté par place (« tete », « doigts:0 »…), sous sa clé d'objet. */
  worn: Record<string, string>;
  /** Objets dont la bulle n'a pas encore été lue : ils ne comptent pas encore. */
  unread: number;
};

type Character = { id: number; class: string };

/**
 * Clé d'un objet porté : son suffixe aléatoire (« de la chouette »), septième champ du lien
 * « item: » de WoW Classic, compris ; il change les caractéristiques.
 */
export function wornItemKey(itemId: number, link: string | null): string {
  const fields = /item:(-?\d+(?::-?\d*)*)/.exec(link ?? "")?.[1]?.split(":");
  const suffix = Number(fields?.[6] || 0);
  return Number(fields?.[0]) === itemId && Number.isInteger(suffix) && suffix > 0 && suffix < 10_000_000 ? `${itemId}:${suffix}` : String(itemId);
}

type Owned = {
  candidates: Map<string, Candidate>;
  worn: Record<string, string>;
  wornItems: Map<string, { name: string | null; quality: number | null; icon: string | null }>;
  specs: Map<string, GearSpec>;
};

/** Candidats de la page Équipement (sacs, banque, courrier, banques de guilde) et objets portés. */
async function ownedCandidates(db: Database, planner: GearPlannerData, character: Character, now: Date): Promise<Owned> {
  const self = planner.characters.find((entry) => entry.id === character.id) ?? null;
  const candidates = collectCandidates(planner, { classToken: character.class, level: 60, character: self }, { places: [...DEFAULT_PLANNER_PLACES], ownArmor: false }, now);
  const links = await db
    .select({ slot: t.characterEquipment.slot, itemId: t.characterEquipment.itemId, link: t.characterEquipment.link })
    .from(t.characterEquipment)
    .where(eq(t.characterEquipment.characterId, character.id));
  const linkOf = new Map(links.map((row) => [row.slot, row]));
  const worn: Record<string, string> = {};
  const wornItems: Owned["wornItems"] = new Map();
  for (const item of planner.equipment[String(character.id)] ?? []) {
    if (item.itemId === null) continue;
    const slot = PLANNER_SLOTS.find((entry) => entry.equipped.includes(item.slot));
    if (!slot) continue;
    const row = linkOf.get(item.slot);
    const key = wornItemKey(item.itemId, row?.itemId === item.itemId ? row.link : null);
    worn[slot.count === 1 ? slot.id : `${slot.id}:${slot.equipped.indexOf(item.slot)}`] = key;
    wornItems.set(key, { name: item.name, quality: item.quality, icon: item.icon });
  }
  const loaded = await loadItemSpecs(db, [...wornItems.keys()].filter((key) => !candidates.has(key)));
  const specs = new Map<string, GearSpec>();
  for (const [key, candidate] of candidates) specs.set(key, candidate.spec);
  for (const [key, spec] of loaded) if (isGear(spec)) specs.set(key, spec);
  return { candidates, worn, wornItems, specs };
}

/** Clés des objets à décrire (candidats et objets portés), du plus haut niveau d'objet au plus bas. */
function orderedKeys(owned: Owned): string[] {
  return [...owned.specs.entries()].sort(([, a], [, b]) => (b.itemLevel ?? 0) - (a.itemLevel ?? 0)).map(([key]) => key);
}

export async function loadOwned(db: Database, planner: GearPlannerData, character: Character, now: Date): Promise<OwnedData> {
  const owned = await ownedCandidates(db, planner, character, now);
  const keys = orderedKeys(owned);
  const tooltips = await storedTooltips(db, keys);
  const items: OwnedItem[] = [];
  let unread = 0;
  for (const key of keys) {
    const lines = tooltips.get(key);
    if (lines === undefined) unread += 1;
    if (!lines) continue;
    const candidate = owned.candidates.get(key);
    const wornInfo = owned.wornItems.get(key);
    items.push({
      itemKey: key,
      name: candidate?.name ?? wornInfo?.name ?? null,
      quality: candidate?.quality ?? wornInfo?.quality ?? null,
      icon: candidate?.icon ?? wornInfo?.icon ?? null,
      spec: owned.specs.get(key)!,
      stats: readItemStats(lines),
      copies: (candidate?.holdings.reduce((sum, holding) => sum + Math.max(1, holding.quantity), 0) ?? 0) + (wornInfo ? 1 : 0),
      worn: wornInfo !== undefined,
      holding: candidate?.holdings[0] ?? null,
    });
  }
  return { items, worn: owned.worn, unread };
}

/**
 * Lit chez Wowhead les bulles jamais lues des objets possédés, les plus hauts niveaux d'objet
 * d'abord, trois à la fois, jusqu'à l'échéance : la suite attend le clic suivant.
 */
export async function readOwnedTooltips(
  db: Database,
  planner: GearPlannerData,
  character: Character,
  options: { now: Date; budgetMs: number; fetch?: Fetch },
): Promise<{ read: number; left: number }> {
  const keys = orderedKeys(await ownedCandidates(db, planner, character, options.now));
  const stored = await storedTooltips(db, keys);
  const todo = keys.filter((key) => !stored.has(key));
  const deadline = Date.now() + options.budgetMs;
  let next = 0;
  let read = 0;
  const worker = async () => {
    while (next < todo.length && Date.now() < deadline) {
      const key = todo[next++];
      const tooltip = await getItemTooltip(db, key, { now: options.now, fetch: options.fetch });
      if (tooltip.status !== "unavailable") read += 1;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { read, left: todo.length - read };
}
