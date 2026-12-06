import type { CrateData, TurnInData, WritData, WritProfession, WritTier } from "./types";

// Rentabilité des commissions d'artisan (Craftsman's Writs) de WoW Forever : ce que coûte la
// réputation auprès de l'Administration commerciale d'Azeroth (Alliance) ou des Transports
// logistiques de Durotar (Horde). Fonctions pures : les prix arrivent par des fonctions de lecture.
//
// Une commission se rend une fois par jour et par personnage. La rendre rapporte une réputation fixe
// par rang et une bourse de pièces au contenu variable ; elle coûte la commission elle-même (achetée,
// ou ce qu'elle se vendrait) et l'objet demandé (acheté, ou fabriqué au prix des composants).

export const TIER_LABELS: Record<WritTier, string> = { journeyman: "Compagnon", expert: "Expert", artisan: "Artisan" };
export const TIER_ORDER: readonly WritTier[] = ["journeyman", "expert", "artisan"];

/** Réputation d'une remise, avant bonus (QuestieDB, reputationReward des quêtes). */
export const TIER_REPUTATION: Record<WritTier, number> = { journeyman: 75, expert: 125, artisan: 200 };

/** Bourse de pièces reçue à la remise : objet et contenu moyen en cuivre (Wowhead, 19/11/2026). */
export const TIER_POUCH: Record<WritTier, { itemId: number; average: number }> = {
  journeyman: { itemId: 284584, average: 3_490 },
  expert: { itemId: 284585, average: 7_507 },
  artisan: { itemId: 284586, average: 15_179 },
};

export const PROFESSION_LABELS: Record<WritProfession, string> = {
  alchemy: "Alchimie",
  blacksmithing: "Forge",
  engineering: "Ingénierie",
  leatherworking: "Travail du cuir",
  tailoring: "Couture",
};
/** Ligne de métier du jeu (skillLine), pour l'icône et les métiers des personnages. */
export const PROFESSION_SKILL_LINES: Record<WritProfession, number> = { alchemy: 171, blacksmithing: 164, engineering: 202, leatherworking: 165, tailoring: 197 };

/** Faveur marchande et argent d'une caisse remplie, par niveau ; le double pour les matériaux fabriqués. */
export const CRATE_FAVOR = [5, 10, 15, 20] as const;
export const CRATE_SILVER = [250, 500, 750, 1_000] as const;
export const CRATE_LEVEL_LABELS = ["Apprenti", "Compagnon", "Expert", "Artisan"] as const;

/** Faux reçu de livraison : 15 faveurs chez le scribe du camp (dès Amical), 50 réputation sur une caisse vide. */
export const RECEIPT = { itemId: 262902, favor: 15, reputation: 50, silver: 100 } as const;

/** Paliers, en réputation cumulée depuis le début de Neutre. */
export const STANDINGS = [
  { label: "Neutre", from: 0 },
  { label: "Amical", from: 3_000 },
  { label: "Honoré", from: 9_000 },
  { label: "Révéré", from: 21_000 },
  { label: "Exalté", from: 42_000 },
] as const;
export const EXALTED = 42_000;

/**
 * Prix d'une unité. naowh : « The Market » de NaowhForever, médiane pondérée par la quantité du dernier jour de
 * son historique (à défaut, du dernier scan rapide) ; naowh plus bas : plus bas prix d'achat immédiat, sans
 * médiane connue. Repli sur Auctionator quand NaowhForever n'a pas l'objet : valeur (médiane des plus bas du
 * jour) ou dernier prix.
 */
export type UnitPrice = {
  copper: number;
  basis: "naowh" | "naowh plus bas" | "valeur" | "dernier prix" | "marchand";
  /** Jour du relevé à l'hôtel des ventes. */
  day: string | null;
  /** Quantité en vente au dernier relevé. */
  available: number | null;
  /** Plus bas prix d'achat immédiat relevé par NaowhForever, à côté de sa médiane. */
  low?: number | null;
};

/** Prix d'un objet dans une maison NaowhForever (voir lib/economy/naowh). */
export type NaowhQuote = {
  low: number | null;
  median: number | null;
  listed: number | null;
  pricedAt: Date | null;
  medianAt: Date | null;
  /** Dernier jour de l'historique (The Market). */
  market: { day: string; median: number; listed: number | null } | null;
};

const utcDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

/**
 * Prix d'une unité avec NaowhForever d'abord : le marchand s'il vend moins cher ; sinon « The Market », la
 * médiane du dernier jour de l'historique, ou celle du dernier scan rapide quand elle est plus récente ; sinon le
 * plus bas prix ; sinon le prix de repli (Auctionator). Le plus bas prix accompagne la médiane quand il a été
 * relevé le même jour ou après.
 */
export function naowhUnitPrice(quote: NaowhQuote | undefined, vendor: number | undefined, fallback: UnitPrice | null): UnitPrice | null {
  const low = quote?.low ?? null;
  const lowDay = utcDay(quote?.pricedAt ?? null);
  const scanDay = utcDay(quote?.medianAt ?? null);
  const history = quote?.market ?? null;
  const market =
    history && (quote!.median === null || scanDay === null || history.day >= scanDay)
      ? { copper: history.median, day: history.day, available: history.listed }
      : quote?.median != null
        ? { copper: quote.median, day: scanDay, available: quote.listed }
        : null;
  const naowh: UnitPrice | null = market
    ? {
        copper: Math.round(market.copper),
        basis: "naowh",
        day: market.day,
        available: market.available,
        low: low !== null && lowDay !== null && (market.day === null || lowDay >= market.day) ? low : null,
      }
    : low !== null
      ? { copper: low, basis: "naowh plus bas", day: lowDay, available: quote!.listed }
      : null;
  if (!naowh) return fallback;
  if (vendor !== undefined && vendor <= naowh.copper) return { copper: vendor, basis: "marchand", day: naowh.day, available: naowh.available };
  return naowh;
}

/**
 * Recalcule une fabrication avec d'autres prix de composants : un composant acheté au marchand garde son
 * prix ; les autres prennent le nouveau prix, ou gardent l'ancien quand il manque.
 */
export function repriceCraft(option: CraftOption, unitOf: (itemKey: string) => number | null): CraftOption {
  const reagents = option.reagents.map((reagent) => {
    if (reagent.source === "marchand") return reagent;
    const unit = unitOf(reagent.itemKey);
    return unit === null ? reagent : { ...reagent, unit, source: "hôtel des ventes" as const };
  });
  const total = reagents.reduce<number | null>((sum, reagent) => (sum === null || reagent.unit === null ? null : sum + reagent.unit * reagent.quantity), 0);
  return { ...option, reagents, unitCost: total === null || reagents.length === 0 ? option.unitCost : total / Math.max(1, option.outputQuantity) };
}

export type Crafter = { id: number; name: string; class: string | null };

/** Fabrication de l'objet demandé par une recette connue d'au moins un personnage. */
export type CraftOption = {
  spellId: number;
  crafters: readonly Crafter[];
  /** Objets produits par une fabrication. */
  outputQuantity: number;
  /** Coût des composants pour une unité produite ; null quand un prix manque. */
  unitCost: number | null;
  reagents: readonly { itemKey: string; quantity: number; unit: number | null; source: "marchand" | "hôtel des ventes" | "inconnu" }[];
};

export type WritLookups = {
  priceOf: (itemId: number) => UnitPrice | null;
  craftOf: (itemId: number) => CraftOption | null;
  ownedOf: (itemId: number) => number;
};

export type WritRow = {
  writ: WritData;
  turnIn: TurnInData | null;
  reputation: number;
  pouch: number;
  writPrice: UnitPrice | null;
  /** Prix d'une unité de l'objet demandé à l'hôtel des ventes. */
  itemPrice: UnitPrice | null;
  craft: CraftOption | null;
  /** L'objet demandé (quantité comprise) par le moyen le moins cher dont le prix est connu. */
  item: { cost: number; source: "fabrication" | "achat" } | null;
  /** Commission et objet ; null quand l'un des deux prix manque. */
  cost: number | null;
  /** Bourse moyenne moins le coût : positif, la remise rapporte ; négatif, ce que coûte la réputation. */
  net: number | null;
  /** Même calcul pour une commission déjà en sac, sans la compter. */
  netWithoutWrit: number | null;
  /** Or net dépensé pour 100 points de réputation ; négatif quand la remise rapporte. */
  costPer100: number | null;
  owned: { writs: number; items: number };
};

export function writRow(writ: WritData, turnIns: Readonly<Record<string, TurnInData>>, lookups: WritLookups): WritRow {
  const reputation = TIER_REPUTATION[writ.tier];
  const pouch = TIER_POUCH[writ.tier].average;
  const writPrice = lookups.priceOf(writ.id);
  const itemPrice = lookups.priceOf(writ.item);
  const craft = lookups.craftOf(writ.item);
  const options = [
    craft?.unitCost != null ? { cost: craft.unitCost * writ.count, source: "fabrication" as const } : null,
    itemPrice ? { cost: itemPrice.copper * writ.count, source: "achat" as const } : null,
  ].filter((option) => option !== null);
  const item = options.length === 0 ? null : options.reduce((best, option) => (option.cost < best.cost ? option : best));
  const cost = item && writPrice ? Math.round(item.cost + writPrice.copper) : null;
  const net = cost === null ? null : pouch - cost;
  return {
    writ,
    turnIn: writ.turnIn === null ? null : (turnIns[writ.turnIn] ?? null),
    reputation,
    pouch,
    writPrice,
    itemPrice,
    craft,
    item: item && { cost: Math.round(item.cost), source: item.source },
    cost,
    net,
    netWithoutWrit: item ? pouch - Math.round(item.cost) : null,
    costPer100: net === null ? null : Math.round((-net / reputation) * 100),
    owned: { writs: lookups.ownedOf(writ.id), items: lookups.ownedOf(writ.item) },
  };
}

/** Du moins cher au plus cher par point de réputation ; sans prix complet, à la fin, par rang puis identifiant. */
export function compareByCost(a: WritRow, b: WritRow): number {
  if (a.costPer100 !== null && b.costPer100 !== null) return a.costPer100 - b.costPer100 || a.writ.id - b.writ.id;
  if (a.costPer100 !== null) return -1;
  if (b.costPer100 !== null) return 1;
  return TIER_ORDER.indexOf(b.writ.tier) - TIER_ORDER.indexOf(a.writ.tier) || a.writ.id - b.writ.id;
}

export type DailyPlan = {
  steps: { row: WritRow; reputation: number; net: number }[];
  reputation: number;
  net: number;
  /** Réputation voulue. */
  target: number;
  /** Faux quand toutes les commissions au prix complet ne suffisent pas en un jour. */
  reached: boolean;
};

/** Réputation voulue par défaut, sans personnage connu : le palier Amical depuis Neutre. */
export const DEFAULT_GOAL = 3_000;

/**
 * Plan du jour pour une réputation voulue : les commissions au prix complet, les moins chères d'abord,
 * jusqu'à la cible. Chacune une fois : une commission se rend une fois par jour et par personnage, mais
 * des commissions différentes ne se limitent pas entre elles.
 */
export function goalPlan(rows: readonly WritRow[], target: number): DailyPlan {
  const priced = rows.filter((row) => row.costPer100 !== null).sort(compareByCost);
  const steps: DailyPlan["steps"] = [];
  let reputation = 0;
  let net = 0;
  for (const row of priced) {
    if (reputation >= target) break;
    reputation += row.reputation;
    net += row.net!;
    steps.push({ row, reputation, net });
  }
  return { steps, reputation, net, target, reached: reputation >= target };
}

/**
 * Lignes de la liste d'achats pour une commission : la commission, puis l'objet demandé, ou les
 * composants quand la fabrication est retenue (autant de fabrications que la quantité l'exige).
 */
export function shoppingLinesOf(row: WritRow): { itemId: number; quantity: number }[] {
  const lines = [{ itemId: row.writ.id, quantity: 1 }];
  if (row.item?.source === "fabrication" && row.craft) {
    const crafts = Math.ceil(row.writ.count / Math.max(1, row.craft.outputQuantity));
    for (const reagent of row.craft.reagents) {
      const itemId = Number(reagent.itemKey);
      if (Number.isSafeInteger(itemId) && itemId > 0) lines.push({ itemId, quantity: reagent.quantity * crafts });
    }
  } else {
    lines.push({ itemId: row.writ.item, quantity: row.writ.count });
  }
  return lines;
}

/** Palier d'une réputation cumulée, et ce qui manque pour le suivant et pour Exalté. */
export function standingOf(value: number): { label: string; next: { label: string; missing: number } | null; toExalted: number } {
  let index = 0;
  for (let i = 0; i < STANDINGS.length; i++) if (value >= STANDINGS[i].from) index = i;
  const next = STANDINGS[index + 1];
  return {
    label: STANDINGS[index].label,
    next: next ? { label: next.label, missing: next.from - value } : null,
    toExalted: Math.max(0, EXALTED - value),
  };
}

/** Estimation pour un objectif de réputation, au rythme d'un plan quotidien : jours et or net. */
export function goalEstimate(missing: number, plan: DailyPlan): { days: number; net: number } | null {
  if (missing <= 0) return { days: 0, net: 0 };
  if (plan.reputation <= 0) return null;
  return { days: Math.ceil(missing / plan.reputation), net: Math.round((plan.net / plan.reputation) * missing) };
}

export type CrateRow = {
  crate: CrateData;
  favor: number;
  silver: number;
  /** Prix d'une caisse vide à l'hôtel des ventes. */
  empty: UnitPrice | null;
  bundles: { itemId: number; count: number; cost: number | null }[];
  /** Le remplissage le moins cher dont le prix est connu. */
  fill: { itemId: number; count: number; cost: number } | null;
  /** Caisse vide et remplissage, moins l'argent payé à la remise. */
  net: number | null;
  perFavor: number | null;
};

export function crateRow(crate: CrateData, priceOf: (itemId: number) => UnitPrice | null): CrateRow {
  const factor = crate.crafted ? 2 : 1;
  const favor = CRATE_FAVOR[crate.level - 1] * factor;
  const silver = CRATE_SILVER[crate.level - 1] * factor;
  const empty = priceOf(crate.id);
  const bundles = crate.bundles.map(([itemId, count]) => {
    const price = priceOf(itemId);
    return { itemId, count, cost: price === null ? null : price.copper * count };
  });
  const fill = bundles.reduce<CrateRow["fill"]>(
    (best, bundle) => (bundle.cost !== null && (best === null || bundle.cost < best.cost) ? { itemId: bundle.itemId, count: bundle.count, cost: bundle.cost } : best),
    null,
  );
  const net = empty && fill ? Math.round(empty.copper + fill.cost - silver) : null;
  return { crate, favor, silver, empty, bundles, fill, net, perFavor: net === null ? null : net / favor };
}

/**
 * Réputation par faux reçus : 15 faveurs achetées au meilleur prix par caisse remplie, plus une
 * caisse vide, moins l'argent de la remise, pour 50 points. Ni l'une ni l'autre n'est journalière.
 */
export function receiptRoute(crates: readonly CrateRow[]): { perFavor: number; empty: number; cost: number; costPer100: number; favorFrom: CrateRow } | null {
  const best = crates.filter((row) => row.perFavor !== null).sort((a, b) => a.perFavor! - b.perFavor!)[0];
  const empties = crates.flatMap((row) => (row.empty ? [row.empty.copper] : []));
  if (!best || empties.length === 0) return null;
  const empty = Math.min(...empties);
  const cost = Math.round(RECEIPT.favor * best.perFavor! + empty - RECEIPT.silver);
  return { perFavor: best.perFavor!, empty, cost, costPer100: Math.round((cost / RECEIPT.reputation) * 100), favorFrom: best };
}
