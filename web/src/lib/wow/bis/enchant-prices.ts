import type { Database } from "@/db/client";
import { loadItemNames } from "@/lib/economy/item-names";
import { loadEconomy } from "@/lib/economy/load";
import { listNaowhHouses, loadNaowhPrices, naowhHouseLabel } from "@/lib/economy/naowh";
import { naowhUnitPrice, type UnitPrice } from "@/lib/writs/analysis";
import { unitPriceOf } from "@/lib/writs/load";
import type { Reagent } from "./enchant-cost";
import { ENCHANTS, REAGENT_NAMES } from "./enchants-data";

// Prix des composants de tous les enchantements du catalogue, avec la même règle que la page Commissions :
// « The Market » de NaowhForever d'abord, Auctionator à défaut, et le marchand quand il est moins cher. La
// maison est celle de la faction du personnage.

/** market : hôtel des ventes lu, pour le dire sous la fiche ; null sans aucun relevé. */
export type EnchantPrices = { reagents: Record<string, Reagent>; market: string | null };

/** Objets de métier qui servent de composant à un autre (un renfort lourd dans un renfort énergique). */
const CRAFTED = new Map(Object.values(ENCHANTS).flatMap((data) => (data.item !== undefined && data.materials ? [[data.item, data.materials] as const] : [])));
const MAX_DEPTH = 4;

type Priced = { unit: number; basis: Reagent["basis"]; day: string | null };

/** Prix d'un composant : acheté, ou fabriqué quand c'est moins cher ou que personne ne le vend. */
export function reagentPrice(itemId: number, priceOf: (itemId: number) => UnitPrice | null, depth = 0): Priced | null {
  const price = priceOf(itemId);
  const bought: Priced | null = price && { unit: price.copper, basis: price.basis, day: price.day };
  const materials = CRAFTED.get(itemId);
  if (!materials || depth >= MAX_DEPTH) return bought;
  let crafted = 0;
  for (const [part, count] of materials) {
    const unit = reagentPrice(part, priceOf, depth + 1)?.unit;
    if (unit === undefined) return bought;
    crafted += unit * count;
  }
  return bought !== null && bought.unit <= crafted ? bought : { unit: crafted, basis: "fabrication", day: null };
}

export async function loadEnchantPrices(db: Database, faction: string | null, now: Date): Promise<EnchantPrices> {
  const ids = Object.keys(REAGENT_NAMES).map(Number);
  const [economy, houses, names] = await Promise.all([loadEconomy(db, { now }), listNaowhHouses(db, "_forever_"), loadItemNames(db, ids.map(String))]);
  const house = houses.find((candidate) => candidate.side === faction) ?? houses[0] ?? null;
  const quotes = house ? await loadNaowhPrices(db, house.id, ids) : new Map();
  const fallbackOf = unitPriceOf(economy);
  const priceOf = (itemId: number) => naowhUnitPrice(quotes.get(itemId), economy?.vendor.get(String(itemId)), fallbackOf(itemId));
  const reagents: EnchantPrices["reagents"] = {};
  for (const id of ids) {
    const known = names.get(String(id));
    const price = reagentPrice(id, priceOf);
    reagents[String(id)] = {
      name: known?.name ?? REAGENT_NAMES[String(id)],
      quality: known?.quality ?? null,
      icon: known?.icon ?? null,
      unit: price?.unit ?? null,
      basis: price?.basis ?? null,
      day: price?.day ?? null,
    };
  }
  return { reagents, market: house ? naowhHouseLabel(house) : (economy?.market.label ?? null) };
}
