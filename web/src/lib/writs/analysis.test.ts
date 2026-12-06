import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  compareByCost,
  crateRow,
  dailyPlan,
  goalEstimate,
  receiptRoute,
  standingOf,
  writRow,
  type CraftOption,
  type UnitPrice,
  type WritLookups,
} from "./analysis";
import type { CrateData, TurnInData, WritData } from "./types";

// Rentabilité des commissions : données fictives (identifiants et prix inventés).

const price = (copper: number): UnitPrice => ({ copper, basis: "valeur", day: "2026-12-05", available: 3 });
const turnIns: Record<string, TurnInData> = { "500": { name: "Saule", zone: 1443, x: 62, y: 39.4 } };
const writ = (id: number, tier: WritData["tier"], item: number, count = 1, turnIn: string | null = "500"): WritData => ({
  id,
  quest: id + 1000,
  tier,
  professions: ["tailoring"],
  item,
  count,
  turnIn,
});

const lookups = (prices: Record<number, number>, crafts: Record<number, CraftOption> = {}, owned: Record<number, number> = {}): WritLookups => ({
  priceOf: (itemId) => (itemId in prices ? price(prices[itemId]) : null),
  craftOf: (itemId) => crafts[itemId] ?? null,
  ownedOf: (itemId) => owned[itemId] ?? 0,
});

const craft = (unitCost: number | null): CraftOption => ({ spellId: 1, crafters: [{ id: 7, name: "Zoé", class: "MAGE" }], unitCost, reagents: [] });

describe("commissions d'artisan", () => {
  test("coût : commission et objet acheté, moins la bourse moyenne, rapporté à 100 réputation", () => {
    // Expert : 125 réputation, bourse moyenne 75 pa 07.
    const row = writRow(writ(1, "expert", 10), turnIns, lookups({ 1: 20_000, 10: 30_000 }));
    assert.equal(row.cost, 50_000);
    assert.equal(row.net, 7_507 - 50_000);
    assert.equal(row.netWithoutWrit, 7_507 - 30_000);
    assert.equal(row.costPer100, Math.round(((50_000 - 7_507) / 125) * 100));
    assert.equal(row.item?.source, "achat");
    assert.equal(row.turnIn?.name, "Saule");
  });

  test("fabrication moins chère que l'achat : retenue, quantité comprise", () => {
    const row = writRow(writ(2, "journeyman", 11, 2), turnIns, lookups({ 2: 1_000, 11: 5_000 }, { 11: craft(1_500) }));
    assert.deepEqual(row.item, { cost: 3_000, source: "fabrication" });
    assert.equal(row.cost, 4_000);
    // Une fabrication sans prix de composants ne remplace pas l'achat.
    const unknown = writRow(writ(2, "journeyman", 11, 2), turnIns, lookups({ 2: 1_000, 11: 5_000 }, { 11: craft(null) }));
    assert.deepEqual(unknown.item, { cost: 10_000, source: "achat" });
    assert.notEqual(unknown.craft, null);
  });

  test("sans prix de la commission : pas de coût complet, mais le gain d'une commission déjà en sac", () => {
    const row = writRow(writ(3, "artisan", 12, 1, null), turnIns, lookups({ 12: 10_000 }, {}, { 3: 2 }));
    assert.equal(row.cost, null);
    assert.equal(row.costPer100, null);
    assert.equal(row.netWithoutWrit, 15_179 - 10_000);
    assert.deepEqual(row.owned, { writs: 2, items: 0 });
    assert.equal(row.turnIn, null);
  });

  test("tri : la moins chère d'abord, les remises qui rapportent en tête, les prix incomplets à la fin", () => {
    const rows = [
      writRow(writ(4, "journeyman", 13), turnIns, lookups({ 4: 5_000, 13: 5_000 })),
      writRow(writ(5, "artisan", 14), turnIns, lookups({ 14: 1 })),
      writRow(writ(6, "artisan", 15), turnIns, lookups({ 6: 100, 15: 100 })),
      writRow(writ(7, "expert", 16), turnIns, lookups({ 7: 10_000, 16: 10_000 })),
    ];
    assert.deepEqual(
      [...rows].sort(compareByCost).map((row) => row.writ.id),
      [6, 4, 7, 5],
    );
    assert.ok(rows[2].costPer100! < 0, "la bourse couvre la commission et l'objet");
  });

  test("plan du jour : cumul des moins chères, une fois chacune", () => {
    const rows = [
      writRow(writ(8, "expert", 17), turnIns, lookups({ 8: 10_000, 17: 10_000 })),
      writRow(writ(9, "artisan", 18), turnIns, lookups({ 9: 100, 18: 100 })),
      writRow(writ(10, "journeyman", 19), turnIns, lookups({ 19: 100 })),
    ];
    const plan = dailyPlan(rows, 5);
    assert.deepEqual(
      plan.steps.map((step) => [step.row.writ.id, step.reputation]),
      [
        [9, 200],
        [8, 325],
      ],
    );
    assert.equal(plan.net, 15_179 - 200 + 7_507 - 20_000);
    assert.equal(dailyPlan(rows, 1).steps.length, 1);
  });

  test("paliers et estimation d'un objectif", () => {
    assert.deepEqual(standingOf(0), { label: "Neutre", next: { label: "Amical", missing: 3_000 }, toExalted: 42_000 });
    assert.deepEqual(standingOf(10_500), { label: "Honoré", next: { label: "Révéré", missing: 10_500 }, toExalted: 31_500 });
    assert.deepEqual(standingOf(42_999), { label: "Exalté", next: null, toExalted: 0 });
    const plan = { steps: [], reputation: 400, net: -20_000 };
    assert.deepEqual(goalEstimate(1_000, plan), { days: 3, net: -50_000 });
    assert.deepEqual(goalEstimate(0, plan), { days: 0, net: 0 });
    assert.equal(goalEstimate(1_000, { steps: [], reputation: 0, net: 0 }), null);
  });

  test("caisses : remplissage le moins cher, faveur et argent doublés pour les matériaux fabriqués", () => {
    const gathered: CrateData = { id: 20, level: 2, crafted: false, bundles: [[30, 10], [31, 20]] };
    const crafted: CrateData = { id: 21, level: 2, crafted: true, bundles: [[32, 5]] };
    const prices = lookups({ 20: 1_000, 21: 3_000, 30: 500, 31: 200, 32: 2_000 }).priceOf;
    const a = crateRow(gathered, prices);
    assert.deepEqual(a.fill, { itemId: 31, count: 20, cost: 4_000 });
    assert.equal(a.favor, 10);
    assert.equal(a.silver, 500);
    assert.equal(a.net, 1_000 + 4_000 - 500);
    const b = crateRow(crafted, prices);
    assert.equal(b.favor, 20);
    assert.equal(b.silver, 1_000);
    assert.equal(b.perFavor, (3_000 + 10_000 - 1_000) / 20);

    // Faux reçu : 15 faveurs au meilleur prix (450 pc) et la caisse vide la moins chère (1 000 pc), moins 1 pa.
    const route = receiptRoute([a, b]);
    assert.equal(route?.favorFrom.crate.id, 20);
    assert.equal(route?.cost, 15 * 450 + 1_000 - 100);
    assert.equal(route?.costPer100, Math.round(((15 * 450 + 1_000 - 100) / 50) * 100));
    assert.equal(receiptRoute([crateRow(gathered, () => null)]), null);
  });
});
