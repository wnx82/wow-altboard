import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as t from "@/db/schema";

// Lecture des prix de l'hôtel des ventes relevés par NaowhForever (voir docs/NAOWH-MARKET-DATA-MODEL.md) :
// les maisons connues, et pour chaque objet d'une maison son dernier prix (module Auction Prices) et sa
// médiane du dernier jour relevé (module The Market, historique par jour).

export type NaowhHouse = {
  id: number;
  flavor: string;
  houseKey: string;
  realm: string;
  side: "Alliance" | "Horde" | "Blackwater";
  /** Dernier scan reçu de cette maison, tous comptes confondus. */
  scannedAt: Date | null;
  /** Objets du plus grand relevé reçu. */
  items: number;
};

/**
 * Prix d'un objet dans une maison, à l'unité. low, median : plus bas prix d'achat immédiat et médiane pondérée
 * par la quantité du dernier scan ; market : médiane et annonces du dernier jour de l'historique (The Market).
 */
export type NaowhPrice = {
  low: number | null;
  median: number | null;
  listed: number | null;
  pricedAt: Date | null;
  medianAt: Date | null;
  market: { day: string; median: number; listed: number | null } | null;
};

/** Maisons d'une version du jeu, la plus récemment scannée d'abord. */
export async function listNaowhHouses(db: Database, flavor: string): Promise<NaowhHouse[]> {
  const rows = await db
    .select({
      id: t.naowhHouses.id,
      flavor: t.naowhHouses.flavor,
      houseKey: t.naowhHouses.houseKey,
      realm: t.naowhHouses.realm,
      side: t.naowhHouses.side,
      scannedAt: sql<Date | null>`max(${t.naowhImports.scannedAt})`.mapWith((value) => (value === null ? null : new Date(value))),
      items: sql<number>`coalesce(max(${t.naowhImports.itemsCount}), 0)::int`,
    })
    .from(t.naowhHouses)
    .leftJoin(t.naowhImports, eq(t.naowhImports.houseId, t.naowhHouses.id))
    .where(eq(t.naowhHouses.flavor, flavor))
    .groupBy(t.naowhHouses.id);
  return rows
    .filter((row) => row.side === "Alliance" || row.side === "Horde" || row.side === "Blackwater")
    .map((row) => ({ ...row, side: row.side as NaowhHouse["side"] }))
    .sort((a, b) => (b.scannedAt?.getTime() ?? -1) - (a.scannedAt?.getTime() ?? -1) || b.items - a.items || a.id - b.id);
}

/** Derniers prix des objets d'une maison (tous sans liste), et leur dernier jour dans l'historique. */
export async function loadNaowhPrices(db: Database, houseId: number, itemIds?: readonly number[]): Promise<Map<number, NaowhPrice>> {
  const [rows, days] = await Promise.all([loadScanPrices(db, houseId, itemIds), loadLatestDays(db, houseId, itemIds)]);
  const prices = new Map<number, NaowhPrice>(rows.map(({ itemId, ...price }) => [itemId, { ...price, market: null }]));
  for (const { itemId, ...market } of days) {
    const price = prices.get(itemId);
    if (price) price.market = market;
    else prices.set(itemId, { low: null, median: null, listed: null, pricedAt: null, medianAt: null, market });
  }
  return prices;
}

function loadScanPrices(db: Database, houseId: number, itemIds: readonly number[] | undefined) {
  return db
    .select({
      itemId: t.naowhPrices.itemId,
      low: t.naowhPrices.lowCopper,
      median: t.naowhPrices.medianCopper,
      listed: t.naowhPrices.listed,
      pricedAt: t.naowhPrices.pricedAt,
      medianAt: t.naowhPrices.medianAt,
    })
    .from(t.naowhPrices)
    .where(and(eq(t.naowhPrices.houseId, houseId), itemIds && inArray(t.naowhPrices.itemId, [...itemIds])));
}

/** Dernier jour de l'historique de chaque objet (clé primaire maison, objet, jour : un parcours d'index). */
function loadLatestDays(db: Database, houseId: number, itemIds: readonly number[] | undefined) {
  return db
    .selectDistinctOn([t.naowhPriceDays.itemId], {
      itemId: t.naowhPriceDays.itemId,
      day: t.naowhPriceDays.day,
      median: t.naowhPriceDays.medianCopper,
      listed: t.naowhPriceDays.listed,
    })
    .from(t.naowhPriceDays)
    .where(and(eq(t.naowhPriceDays.houseId, houseId), itemIds && inArray(t.naowhPriceDays.itemId, [...itemIds])))
    .orderBy(t.naowhPriceDays.itemId, desc(t.naowhPriceDays.day));
}

/** « CAMWOW EU5 Realm 5 PvE · Alliance » ; « HV neutre » pour Blackwater. */
export const naowhHouseLabel = (house: Pick<NaowhHouse, "realm" | "side">) => `${house.realm} · ${house.side === "Blackwater" ? "HV neutre" : house.side}`;
