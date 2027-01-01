import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as t from "@/db/schema";
import { loadGearPlanner } from "@/lib/dashboard/gear-planner-data";
import { DEFAULT_PLANNER_STATE, type EquippedItem, planGear } from "@/lib/dashboard/gear-planner";
import type { Holding } from "@/lib/dashboard/inventory-view";
import { loadItemNames } from "@/lib/economy/item-names";
import { type GearSpec, isGear } from "../gear";
import { loadItemSpecs } from "../item-specs";
import { describeError } from "@/lib/errors";
import { type EnchantPrices, loadEnchantPrices } from "./enchant-prices";
import { guessSpec } from "./guess";
import type { BisGuide, GearSlotId, RaidLoot } from "./guide";
import type { BisLists } from "./lists";
import { loadOwned, type OwnedData } from "./owned-load";
import { baseItemId } from "./plan";
import { type BisSpec, findSpec, guideUrl, listKey, listPageUrl, ONYXIA_LOOT_KEY, specsForClass } from "./specs";
import { type BisChoices, isBisGuide, isBisLists, isRaidLoot, loadBisChoices, loadCharacterSpec, loadGuides } from "./store";

// Données de l'onglet BiS d'un personnage. Le calcul (planBis) se fait dans le
// navigateur, pour changer de contenu sans recharger : seuls les objets que les listes, le guide et le
// butin d'Onyxia citent sont envoyés, avec leurs exemplaires chez tous les personnages.

/** Nom (français quand le site le connaît, sinon celui de la source, en anglais), qualité, icône et caractéristiques d'un objet. */
export type BisItem = { name: string | null; quality: number | null; icon: string | null; gear?: GearSpec };

/** Meilleur objet en réserve pour un emplacement, d'après la page Équipement (niveau d'objet). */
export type ReservePick = {
  itemKey: string;
  name: string | null;
  quality: number | null;
  icon: string | null;
  gear: GearSpec;
  holding: Holding;
  /** Écart de niveau d'objet avec l'objet porté ; null si l'un des deux est inconnu. */
  delta: number | null;
  bound: boolean;
};

export type WornItem = Pick<EquippedItem, "itemId" | "name" | "quality" | "itemLevel" | "enchantId">;

export type CharacterBisView = {
  character: { id: number; classToken: string; faction: string | null };
  spec: BisSpec;
  /** Spécialisation supposée, faute de choix enregistré, et ce qui l'a fait supposer ; null quand elle a été choisie. */
  guess: { clue: string | null } | null;
  /** Listes BiS et pré-BiS de wowtbc.gg ; null tant qu'elles n'ont pas été lues. */
  lists: { url: string; fetchedAt: string; data: BisLists } | null;
  /** Objets et enchantements que l'utilisateur a choisis, par liste puis par emplacement. */
  choices: BisChoices;
  /** Prix des composants d'enchantement ; null quand les relevés n'ont pas pu être lus. */
  prices: EnchantPrices | null;
  /** Niveau d'objet des objets cités, portés et possédés, sous leur identifiant ; un niveau inconnu est absent. */
  levels: Record<string, number>;
  /** Guide de Wowhead ; null s'il n'existe pas pour cette spécialisation ou n'a pas été lu. */
  guide: { title: string | null; url: string; modifiedAt: string | null; fetchedAt: string; data: BisGuide } | null;
  loot: RaidLoot | null;
  holdings: Holding[];
  /** Caractéristiques des objets cités, sous leur identifiant. */
  specs: Record<string, GearSpec>;
  equipped: number[];
  worn: Partial<Record<GearSlotId, WornItem[]>>;
  reserve: Partial<Record<GearSlotId, ReservePick[]>>;
  items: Record<string, BisItem>;
  holders: Record<string, { name: string; classToken: string | null }>;
  guilds: Record<string, string>;
  /** Équipement possédé avec ses caractéristiques, pour « BiS de mes objets » et la résistance au feu. */
  owned: OwnedData;
};

export type CharacterBisState =
  /** Classe sans liste ni guide (ou inconnue). */
  | { state: "unsupported" }
  | { state: "ready"; specs: BisSpec[]; view: CharacterBisView };

/** Emplacement de l'arme tenue en main droite, tel que l'addon le relève. */
const MAIN_HAND = 16;

/** Spécialisation supposée d'après les statistiques relevées et l'arme portée. */
async function guessCharacterSpec(db: Database, character: { id: number; class: string | null }, equipment: readonly EquippedItem[] | undefined) {
  const [stats] = await db
    .select({ level: t.characters.level, spellPower: t.characterStats.spellPower, healing: t.characterStats.healing, attackPower: t.characterStats.attackPower, defense: t.characterStats.defense })
    .from(t.characters)
    .leftJoin(t.characterStats, eq(t.characterStats.characterId, t.characters.id))
    .where(eq(t.characters.id, character.id));
  const weapon = equipment?.find((item) => item.slot === MAIN_HAND)?.spec ?? null;
  return guessSpec(character.class, { ...(stats ?? { level: null, spellPower: null, healing: null, attackPower: null, defense: null }), weapon });
}

/**
 * Onglet BiS d'un personnage : sa spécialisation, choisie ou supposée, et ce que la base garde pour
 * elle. Listes ou guide jamais lus : null, et la section les demande.
 */
export async function loadCharacterBis(
  db: Database,
  character: { id: number; class: string | null; faction: string | null },
  now: Date,
): Promise<CharacterBisState> {
  const specs = specsForClass(character.class);
  if (specs.length === 0 || character.class === null) return { state: "unsupported" };
  const [chosen, planner] = await Promise.all([loadCharacterSpec(db, character.id), loadGearPlanner(db, now)]);
  const chosenSpec = findSpec(chosen);
  const guess = chosenSpec?.classToken === character.class ? null : await guessCharacterSpec(db, character, planner.equipment[String(character.id)]);
  const spec = guess?.spec ?? chosenSpec;
  if (!spec) return { state: "unsupported" };
  const [guides, choices, prices] = await Promise.all([
    loadGuides(db, [spec.key, listKey(spec), ONYXIA_LOOT_KEY]),
    loadBisChoices(db, character.id, spec.key),
    // Les prix sont un complément : sans eux, le BiS et ses enchantements restent lisibles.
    loadEnchantPrices(db, character.faction, now).catch((error: unknown) => {
      console.error(JSON.stringify({ event: "bis.prices.failed", characterId: character.id, error: describeError(error) }));
      return null;
    }),
  ]);
  const guideRow = guides.get(spec.key);
  const guide = guideRow && isBisGuide(guideRow.data) ? guideRow.data : null;
  const listsRow = guides.get(listKey(spec));
  const lists = listsRow && isBisLists(listsRow.data) ? listsRow.data : null;
  const lootRow = guides.get(ONYXIA_LOOT_KEY);
  const loot = lootRow && isRaidLoot(lootRow.data) ? lootRow.data : null;

  // Objets cités : ceux des listes et du guide, puis le butin d'Onyxia.
  const cited = new Set<number>(Object.keys(lists?.items ?? {}).map(Number));
  for (const section of guide?.sections ?? []) for (const option of section.options) for (const variant of option.variants) cited.add(variant.itemId);
  for (const itemId of loot?.itemIds ?? []) cited.add(itemId);

  const plan = planGear(planner, { ...DEFAULT_PLANNER_STATE, target: String(character.id) }, now);
  const owned = await loadOwned(db, planner, { id: character.id, class: character.class }, now);
  const reserve: CharacterBisView["reserve"] = {};
  const worn: CharacterBisView["worn"] = {};
  for (const slot of plan?.slots ?? []) {
    const id = slot.slot.id as GearSlotId;
    worn[id] = slot.equipped.map((item) => ({ itemId: item.itemId, name: item.name, quality: item.quality, itemLevel: item.itemLevel, enchantId: item.enchantId }));
    reserve[id] = slot.picks.map((pick) => ({
      itemKey: pick.itemKey,
      name: pick.name,
      quality: pick.quality,
      icon: pick.icon,
      gear: pick.spec,
      holding: pick.holdings[0],
      delta: pick.delta,
      bound: pick.bound,
    }));
  }

  // Exemplaires des objets cités, chez tous les personnages et dans les banques de guilde.
  const holdings: Holding[] = [];
  for (const entry of planner.entries) if (cited.has(baseItemId(entry.itemKey) ?? 0)) holdings.push({ kind: "character", ...entry });
  for (const guild of planner.guilds) {
    for (const tab of guild.tabs) {
      for (const item of tab.items) if (cited.has(baseItemId(item.itemKey) ?? 0)) holdings.push({ kind: "guild", itemKey: item.itemKey, guildId: guild.id, tab: tab.index, quantity: item.quantity });
    }
  }

  // L'équipement porté est décrit aussi : ses enchantements dépendent du type d'arme.
  const keys = [...new Set([...cited, ...(planner.equipment[String(character.id)] ?? []).flatMap((item) => (item.itemId === null ? [] : [item.itemId]))])].map(String);
  const [names, itemSpecs] = await Promise.all([loadItemNames(db, keys), loadItemSpecs(db, keys)]);
  const specsById: Record<string, GearSpec> = {};
  const items: Record<string, BisItem> = {};
  for (const key of keys) {
    const spec = itemSpecs.get(key);
    const gear = isGear(spec) ? spec : undefined;
    if (gear) specsById[key] = gear;
    const own = names.get(key);
    const fallback = guide?.items[key] ?? lists?.items[key] ?? loot?.items[key];
    items[key] = { name: own?.name ?? fallback?.name ?? null, quality: own?.quality ?? fallback?.quality ?? null, icon: own?.icon ?? fallback?.icon ?? null, ...(gear ? { gear } : {}) };
  }

  // Niveau d'objet : la table du jeu, sinon le relevé de l'addon, sinon wowtbc.gg (butins que le jeu ne publie pas).
  const levels: Record<string, number> = {};
  const setLevel = (id: number | string | null, level: number | null | undefined) => {
    if (id !== null && level !== null && level !== undefined) levels[String(id)] ??= level;
  };
  for (const [key, gear] of Object.entries(specsById)) setLevel(key, gear.itemLevel);
  for (const item of owned.items) setLevel(baseItemId(item.itemKey), item.spec.itemLevel);
  for (const item of planner.equipment[String(character.id)] ?? []) setLevel(item.itemId, item.itemLevel);
  for (const key of [...keys, ...owned.items.map((item) => String(baseItemId(item.itemKey)))]) setLevel(key, lists?.levels?.[key]);

  const holderIds = new Set(holdings.flatMap((holding) => (holding.kind === "character" ? [holding.characterId] : [])));
  for (const picks of Object.values(reserve)) for (const pick of picks ?? []) if (pick.holding.kind === "character") holderIds.add(pick.holding.characterId);
  for (const item of owned.items) if (item.holding?.kind === "character") holderIds.add(item.holding.characterId);
  const holders = Object.fromEntries(planner.characters.filter((entry) => holderIds.has(entry.id)).map((entry) => [String(entry.id), { name: entry.name, classToken: entry.class }]));
  const guilds = Object.fromEntries(planner.guilds.map((guild) => [String(guild.id), guild.name]));

  return {
    state: "ready",
    specs,
    view: {
      character: { id: character.id, classToken: character.class, faction: character.faction },
      spec,
      guess: guess && { clue: guess.clue },
      // Le navigateur n'a pas besoin des niveaux de tous les objets du jeu : ceux de la fiche sont dans levels.
      lists: lists && listsRow ? { url: listPageUrl(spec), fetchedAt: listsRow.fetchedAt.toISOString(), data: { ...lists, levels: lists.levels && {} } } : null,
      choices,
      prices,
      levels,
      guide:
        guide && guideRow
          ? { title: guideRow.title, url: guideUrl(spec.key), modifiedAt: guideRow.modifiedAt?.toISOString() ?? null, fetchedAt: guideRow.fetchedAt.toISOString(), data: guide }
          : null,
      loot,
      holdings,
      specs: specsById,
      equipped: (planner.equipment[String(character.id)] ?? []).flatMap((item) => (item.itemId === null ? [] : [item.itemId])),
      worn,
      reserve,
      items,
      holders,
      guilds,
      owned,
    },
  };
}
