import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Holding } from "@/lib/dashboard/inventory-view";
import type { GearSpec } from "../gear";
import type { BisGuide, BisOption, BisSection } from "./guide";
import { baseItemId, type BisInput, planBis, readContent } from "./plan";

const NOW = new Date("2026-12-10T12:00:00Z");
const ME = 1;
const ALT = 2;

const option = (itemId: number | [number, number], extra: Partial<BisOption> = {}): BisOption => ({
  rank: "BiS",
  variants: Array.isArray(itemId)
    ? [
        { itemId: itemId[0], side: "Alliance" },
        { itemId: itemId[1], side: "Horde" },
      ]
    : [{ itemId, side: null }],
  note: null,
  source: "Source",
  link: null,
  content: null,
  raid: null,
  ...extra,
});

const section = (id: string, slot: BisSection["slot"], types: number[], options: BisOption[], count: 1 | 2 = 1): BisSection => ({ id, label: id, slot, count, types, options });

const plate = (inventoryType: number, extra: Partial<GearSpec> = {}): GearSpec => ({
  itemClass: 4,
  subclass: 4,
  inventoryType,
  itemLevel: 63,
  requiredLevel: 60,
  allowableClass: null,
  bonding: 2,
  ...extra,
});

const held = (itemKey: string, characterId: number, location: "bags" | "bank" | "mail" | "auctions", expiresAt: string | null = null): Holding => ({
  kind: "character",
  itemKey,
  characterId,
  location,
  quantity: 1,
  expiresAt,
});

const GUIDE: BisGuide = {
  title: "Guide",
  modifiedAt: null,
  items: {},
  skipped: [],
  sections: [
    section("tete", "tete", [1], [option(100), option(101, { rank: "Très bon" }), option(102, { rank: "Bon" })]),
    section("epaules", "epaules", [3], [option(200, { content: "onyxia", raid: "Repaire d'Onyxia" }), option([201, 202], { rank: "Très bon" })]),
    section("doigts", "doigts", [11], [option(300, { content: "raid", raid: "Cœur du Magma" }), option(301), option(302), option(303)], 2),
    section("deux-mains", "arme", [17], [option(400)]),
  ],
};

function input(patch: Partial<BisInput> = {}): BisInput {
  return {
    guide: GUIDE,
    loot: null,
    character: { id: ME, classToken: "WARRIOR", faction: "Horde" },
    equipped: [],
    holdings: [],
    specs: new Map(),
    content: "tous",
    now: NOW,
    ...patch,
  };
}

describe("BiS d'un personnage", () => {
  test("identifiant de base d'une clé d'inventaire", () => {
    assert.equal(baseItemId("12640"), 12640);
    assert.equal(baseItemId("10250:1234"), 10250);
    assert.equal(baseItemId("p:1234"), null);
    assert.equal(readContent("onyxia"), "onyxia");
    assert.equal(readContent("autre"), "tous");
  });

  test("statut : porté, puis sacs avant banque, puis autre personnage, lié, à obtenir", () => {
    const plan = planBis(
      input({
        equipped: [301],
        holdings: [held("100", ME, "bank"), held("100:77", ME, "bags"), held("101", ALT, "bags"), held("400", ALT, "bank"), held("302", ALT, "mail")],
        specs: new Map([[400, plate(17, { bonding: 1 })]]),
      }),
    );
    const head = plan.rows[0];
    assert.deepEqual(head.picks.map((pick) => [pick.itemId, pick.status.kind]), [[100, "held"]]);
    const status = head.picks[0].status;
    assert.ok(status.kind === "held" && status.holding.kind === "character" && status.holding.location === "bags", "les sacs passent avant la banque");
    // Le BiS manque à sa place : rien de mieux possédé qu'un objet déjà gardé.
    assert.deepEqual(head.owned, []);
    assert.deepEqual(plan.rows[3].picks.map((pick) => pick.status.kind), ["bound"], "lié quand ramassé chez un autre personnage");
    assert.deepEqual(plan.rows[2].picks.map((pick) => [pick.itemId, pick.status.kind]), [
      [300, "missing"],
      [301, "equipped"],
    ]);
    // Tête 1, épaules 1, doigts 2, deux mains 1 ; un objet lié à un autre personnage compte comme à obtenir.
    assert.deepEqual(plan.counts, { picks: 5, equipped: 1, held: 1, transfer: 0, missing: 3 });
  });

  test("déjà possédé : les mieux classés que le personnage a, à la place d'un BiS qui manque", () => {
    const plan = planBis(input({ holdings: [held("102", ALT, "bank")], equipped: [101] }));
    const head = plan.rows[0];
    assert.deepEqual(head.picks.map((pick) => pick.itemId), [100]);
    assert.deepEqual(head.owned.map((entry) => [entry.itemId, entry.status.kind]), [[101, "equipped"]]);
    assert.deepEqual(head.options.slice(2).map((entry) => [entry.itemId, entry.status.kind]), [[102, "transfer"]]);
  });

  test("objet par faction : celui de la faction du personnage", () => {
    const plan = planBis(input({ content: "sans-raid" }));
    assert.deepEqual(plan.rows[1].picks.map((pick) => pick.itemId), [202]);
    const alliance = planBis(input({ content: "sans-raid", character: { id: ME, classToken: "WARRIOR", faction: "Alliance" } }));
    assert.deepEqual(alliance.rows[1].picks.map((pick) => pick.itemId), [201]);
  });

  test("contenu : sans raid, avec Onyxia, tous les raids", () => {
    const all = planBis(input());
    assert.deepEqual(all.rows[1].picks.map((pick) => pick.itemId), [200]);
    assert.deepEqual(all.rows[2].picks.map((pick) => pick.itemId), [300, 301]);

    const onyxia = planBis(input({ content: "onyxia" }));
    assert.deepEqual(onyxia.rows[1].picks.map((pick) => pick.itemId), [200]);
    assert.deepEqual(onyxia.rows[2].picks.map((pick) => pick.itemId), [301, 302]);
    assert.equal(onyxia.rows[2].hidden, 1);

    const none = planBis(input({ content: "sans-raid" }));
    assert.deepEqual(none.rows[1].picks.map((pick) => pick.itemId), [202]);
    assert.equal(none.rows[1].hidden, 1);
  });

  test("butin d'Onyxia : la liste du guide de raid marque aussi les lignes du guide de classe", () => {
    const plan = planBis(input({ content: "sans-raid", loot: { title: null, modifiedAt: null, itemIds: [102], items: {} } }));
    assert.deepEqual(plan.rows[0].options.slice(1).map((entry) => entry.itemId), [101], "102 vient d'Onyxia : écarté sans raid");
    assert.equal(plan.rows[0].hidden, 1);
  });

  test("butin d'Onyxia hors guide : seulement ce que la classe porte, à la bonne place, une fois", () => {
    const loot = { title: null, modifiedAt: null, itemIds: [500, 501, 502, 503, 504], items: { 504: { name: "Hache", quality: 4, icon: null, inventoryType: 17 } } };
    const specs = new Map<number, GearSpec>([
      [500, plate(1, { allowableClass: 1 })], // casque T2 du guerrier
      [501, plate(1, { allowableClass: 1 << 7 })], // casque T2 du mage
      [502, plate(1, { subclass: 1 })], // tissu : tout le monde
      [503, plate(11, { subclass: 0 })], // anneau
      [504, { ...plate(17), itemClass: 2, subclass: 1, inventoryType: 17 }], // hache à deux mains
    ]);
    const plan = planBis(input({ loot, specs, holdings: [held("503", ALT, "bags")] }));
    assert.deepEqual(plan.rows[0].loot.map((entry) => entry.itemId), [500, 502]);
    assert.deepEqual(plan.rows[2].loot.map((entry) => [entry.itemId, entry.status.kind]), [[503, "transfer"]]);
    assert.deepEqual(plan.rows[3].loot.map((entry) => entry.itemId), [504]);
    assert.ok(plan.rows[0].loot.every((entry) => entry.option === null && entry.raid === "Repaire d'Onyxia"));
    // Sans raid : pas de butin.
    assert.deepEqual(planBis(input({ loot, specs, content: "sans-raid" })).rows[0].loot, []);
    // Un objet sans caractéristiques connues n'est pas proposé : sa classe est inconnue.
    assert.deepEqual(planBis(input({ loot, specs: new Map() })).rows[0].loot, []);
  });

  test("courrier échu et banque de guilde", () => {
    const guild: Holding = { kind: "guild", itemKey: "101", guildId: 9, tab: 1, quantity: 1 };
    const plan = planBis(
      input({
        holdings: [held("100", ME, "mail", "2026-12-01T00:00:00Z"), guild],
        // Lié quand ramassé, mais en banque de guilde : transférable.
        specs: new Map([[101, plate(1, { bonding: 1 })]]),
      }),
    );
    assert.equal(plan.rows[0].picks[0].status.kind, "missing");
    assert.deepEqual(plan.rows[0].owned.map((entry) => [entry.itemId, entry.status.kind]), [[101, "transfer"]]);
  });

  test("un même objet n'occupe pas deux places", () => {
    const guide: BisGuide = { ...GUIDE, sections: [section("doigts", "doigts", [11], [option(301), option(301, { rank: "Bon" }), option(302)], 2)] };
    assert.deepEqual(planBis(input({ guide })).rows[0].picks.map((pick) => pick.itemId), [301, 302]);
  });
});
