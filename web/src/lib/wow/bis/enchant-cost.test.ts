import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { UnitPrice } from "@/lib/writs/analysis";
import { type Reagent, enchantCost, sumCosts } from "./enchant-cost";
import { reagentPrice } from "./enchant-prices";
import { findEnchant } from "./enchants";
import { ENCHANTS, REAGENT_NAMES } from "./enchants-data";

const reagent = (name: string, unit: number | null): Reagent => ({ name, quality: null, icon: null, unit, basis: unit === null ? null : "naowh", day: null });

describe("prix d'un enchantement", () => {
  test("somme des composants, or de la quête compris", () => {
    // Caractéristiques supérieures : 4 grands éclats brillants, 15 poudres d'illusion, 10 essences éternelles supérieures.
    const chest = enchantCost(ENCHANTS["20025"], { 14344: reagent("Éclat", 30_000), 16204: reagent("Poudre", 5_000), 16203: reagent("Essence", 20_000) })!;
    assert.deepEqual([chest.total, chest.missing, chest.fee], [4 * 30_000 + 15 * 5_000 + 10 * 20_000, 0, 0]);
    const constitution = enchantCost(ENCHANTS["15389"], {})!;
    assert.deepEqual([constitution.total, constitution.missing, constitution.fee], [300_000, 4, 300_000], "trente pièces d'or, et quatre composants au prix inconnu");
  });

  test("un prix inconnu n'est jamais compté pour rien : le total est un minimum", () => {
    const cost = enchantCost(ENCHANTS["20025"], { 14344: reagent("Éclat", 30_000), 16204: reagent("Poudre", null) })!;
    assert.deepEqual([cost.total, cost.missing], [120_000, 2]);
    assert.deepEqual(cost.lines.map((line) => line.total), [120_000, null, null]);
    assert.equal(enchantCost(ENCHANTS["22593"], {}), null, "vendu par un marchand : rien à chiffrer");
    assert.deepEqual(sumCosts([cost, null, cost]), { total: 240_000, missing: 4, count: 3, unpriced: 1 });
  });

  test("composant fabriqué : au prix le plus bas de l'achat ou de ses propres composants", () => {
    const price = (copper: number): UnitPrice => ({ copper, basis: "naowh", day: "2027-01-01", available: 1 });
    // Renfort d'armure lourd (4265) : 5 cuirs lourds (4234) et une bobine de fil raffiné (2321).
    const market = (prices: Record<number, number>) => (id: number) => (prices[id] === undefined ? null : price(prices[id]));
    assert.deepEqual(reagentPrice(4265, market({ 4234: 100, 2321: 50 })), { unit: 550, basis: "fabrication", day: null });
    assert.equal(reagentPrice(4265, market({ 4234: 100, 2321: 50, 4265: 400 }))?.unit, 400);
    assert.equal(reagentPrice(4265, market({ 4234: 100, 2321: 50, 4265: 900 }))?.unit, 550);
    assert.equal(reagentPrice(4265, market({ 4234: 100 })), null, "un composant inconnu : pas de prix inventé");
    assert.equal(reagentPrice(4265, market({ 4234: 100, 4265: 900 }))?.unit, 900);
  });

  test("catalogue : tout enchantement de métier a ses composants, et chaque composant a un nom", () => {
    for (const [id, data] of Object.entries(ENCHANTS)) {
      if (findEnchant(Number(id))!.from.kind === "craft") assert.ok(data.materials && data.materials.length > 0, id);
      for (const [itemId, count] of data.materials ?? []) {
        assert.ok(REAGENT_NAMES[String(itemId)] && !/^\[|<|&/.test(REAGENT_NAMES[String(itemId)]), `${id} ${itemId}`);
        assert.ok(Number.isInteger(count) && count > 0, `${id} ${itemId}`);
      }
    }
    assert.deepEqual(ENCHANTS["22844"].materials, [[18333, 1], [18335, 1], [14344, 4], [12753, 2]], "Arcanum de focalisation : exigences de la quête");
  });
});
