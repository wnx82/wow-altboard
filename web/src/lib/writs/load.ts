import type { Database } from "@/db/client";
import { listReputationRows, type ReputationCharacter } from "@/lib/dashboard/queries";
import { loadEconomy, type EconomyContext, type ItemName } from "@/lib/economy/load";
import { listNaowhHouses, loadNaowhPrices, type NaowhHouse } from "@/lib/economy/naowh";
import { crateRow, naowhUnitPrice, repriceCraft, writRow, type CraftOption, type CrateRow, type UnitPrice, type WritRow } from "./analysis";
import { CRATES, ITEM_NAMES, TURN_INS, WRITS } from "./data";

// Données de la page Commissions : les 150 commissions évaluées aux prix de NaowhForever (« The Market »
// d'une maison, repli sur Auctionator pour un objet qu'elle n'a pas), les caisses détournées, et la
// réputation de vos personnages auprès de la faction.

/** Faction des commissions : Administration commerciale d'Azeroth (2586) ou son pendant de la Horde. */
const FACTION_NAME = /administration commerciale d.azeroth|transports logistiques de durotar|azeroth commerce authority|durotar supply/i;
export const isWritFaction = (factionId: number, name: string) => factionId === 2586 || FACTION_NAME.test(name);

export type WritStanding = {
  character: ReputationCharacter;
  faction: string;
  /** Réputation cumulée depuis le début de Neutre ; null quand l'addon ne la donne pas. */
  value: number | null;
};

export type WritsPage = {
  economy: EconomyContext | null;
  /** Maisons NaowhForever de WoW Forever, la plus récemment scannée d'abord. */
  houses: NaowhHouse[];
  /** Maison dont les prix sont utilisés ; null sans données NaowhForever (prix d'Auctionator seuls). */
  house: NaowhHouse | null;
  rows: WritRow[];
  crates: CrateRow[];
  standings: WritStanding[];
  /** Noms des objets : ceux de la base, complétés par les noms français de Wowhead. */
  names: Map<string, ItemName>;
};

/** Prix d'une unité : marchand s'il est moins cher, sinon valeur de marché, sinon dernier prix vu. */
export function unitPriceOf(economy: EconomyContext | null): (itemId: number) => UnitPrice | null {
  return (itemId) => {
    if (!economy) return null;
    const key = String(itemId);
    const stats = economy.stats.get(key);
    const vendor = economy.vendor.get(key);
    const market = stats?.marketValue ?? null;
    const seen = { day: stats?.lastDay ?? null, available: stats?.lastAvailable ?? null };
    if (vendor !== undefined && (market === null || vendor <= market)) return { copper: vendor, basis: "marchand", ...seen };
    if (market !== null) return { copper: Math.round(market), basis: "valeur", ...seen };
    if (stats?.current) return { copper: stats.current.minCopper, basis: "dernier prix", day: stats.current.day, available: seen.available };
    return null;
  };
}

/**
 * Recette connue la moins chère qui produit l'objet, avec ses artisans. unitOf, s'il est donné, remplace
 * le prix des composants achetés à l'hôtel des ventes (NaowhForever).
 */
export function craftOptionOf(economy: EconomyContext | null, unitOf?: (itemKey: string) => number | null): (itemId: number) => CraftOption | null {
  const options = new Map<number, CraftOption>();
  if (economy) {
    const crafts = new Map(economy.crafts.map((craft) => [craft.spellId, craft]));
    for (const recipe of economy.recipes) {
      if (recipe.characters.length === 0) continue;
      const craft = crafts.get(recipe.spellId);
      const unitCost = craft?.costMarket == null ? null : craft.costMarket / Math.max(1, recipe.outputQuantity);
      const base: CraftOption = {
        spellId: recipe.spellId,
        crafters: recipe.characters,
        unitCost,
        reagents: (craft?.reagents ?? []).map((reagent) => ({ itemKey: reagent.itemKey, quantity: reagent.quantity, unit: reagent.unitMarket, source: reagent.source })),
      };
      const option = unitOf ? repriceCraft(base, recipe.outputQuantity, unitOf) : base;
      const current = options.get(recipe.outputItemId);
      if (!current || (option.unitCost !== null && (current.unitCost === null || option.unitCost < current.unitCost))) options.set(recipe.outputItemId, option);
    }
  }
  return (itemId) => options.get(itemId) ?? null;
}

export async function loadWritsPage(db: Database, now: Date, options: { houseId?: number | null } = {}): Promise<WritsPage> {
  const [economy, reputations, houses] = await Promise.all([loadEconomy(db, { now }), listReputationRows(db), listNaowhHouses(db, "_forever_")]);
  const house = houses.find((candidate) => candidate.id === options.houseId) ?? houses[0] ?? null;
  const quotes = house ? await loadNaowhPrices(db, house.id) : new Map();
  const fallbackOf = unitPriceOf(economy);
  const priceOf = (itemId: number) => naowhUnitPrice(quotes.get(itemId), economy?.vendor.get(String(itemId)), fallbackOf(itemId));
  const craftOf = craftOptionOf(economy, (itemKey) => priceOf(Number(itemKey))?.copper ?? null);
  const ownedOf = (itemId: number) => economy?.stock.get(String(itemId)) ?? 0;

  const names = new Map<string, ItemName>(economy?.names);
  for (const [id, [name, quality, icon]] of Object.entries(ITEM_NAMES)) {
    const known = names.get(id);
    if (!known?.name) names.set(id, { name, quality, icon });
    else if (!known.icon && icon) names.set(id, { ...known, icon });
  }

  return {
    economy,
    houses,
    house,
    rows: WRITS.map((writ) => writRow(writ, TURN_INS, { priceOf, craftOf, ownedOf })),
    crates: CRATES.map((crate) => crateRow(crate, priceOf)),
    standings: reputations
      .filter((row) => isWritFaction(row.factionId, row.name))
      .map((row) => ({ character: row.character, faction: row.name, value: row.currentValue }))
      .sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.character.name.localeCompare(b.character.name, "fr")),
    names,
  };
}
