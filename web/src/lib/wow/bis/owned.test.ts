import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ARMOR, type GearSpec, WEAPON } from "../gear";
import { type OwnedItem, type OwnedPlan, planOwned } from "./owned";
import { wornItemKey } from "./owned-load";
import type { ItemSet, Stats } from "./stats";
import { weightsOf } from "./weights";

// Objets inventés, valeurs choisies pour que les calculs se lisent : le guerrier Fureur compte une
// Force pour 2,2, un pour cent de toucher pour 25, une Endurance pour 0,2.

const armor = (inventoryType: number, subclass = 4): GearSpec => ({ itemClass: ARMOR, subclass, inventoryType, itemLevel: 60, requiredLevel: 55, allowableClass: null, bonding: 2 });
const weapon = (inventoryType: number, subclass = 7): GearSpec => ({ itemClass: WEAPON, subclass, inventoryType, itemLevel: 60, requiredLevel: 55, allowableClass: null, bonding: 2 });

function item(itemKey: string, spec: GearSpec, stats: Stats, options: { set?: ItemSet; unique?: boolean; copies?: number; worn?: boolean } = {}): OwnedItem {
  return {
    itemKey,
    name: `Objet ${itemKey}`,
    quality: 3,
    icon: null,
    spec,
    stats: { stats, unique: options.unique ?? false, set: options.set ?? null, unscored: [] },
    copies: options.copies ?? 1,
    worn: options.worn ?? false,
    holding: null,
  };
}

const fury = weightsOf("warrior/fury")!;
const pick = (plan: OwnedPlan, place: string) => plan.best.picks.find((entry) => entry.place.id === place)?.item?.itemKey ?? null;

describe("planOwned", () => {
  it("chaque emplacement prend l'objet qui vaut le plus pour la spécialisation", () => {
    const plan = planOwned({
      items: [item("1", armor(1), { str: 20 }), item("2", armor(1), { sta: 40 }), item("3", armor(5), { str: 10 }, { worn: true })],
      classToken: "WARRIOR",
      weights: fury,
      mode: "raid",
      worn: { torse: "3" },
    });
    assert.equal(pick(plan, "tete"), "1");
    assert.equal(pick(plan, "torse"), "3");
    assert.equal(pick(plan, "jambes"), null);
    assert.ok(Math.abs(plan.best.total - 66) < 1e-9);
    assert.ok(Math.abs(plan.worn.total - 22) < 1e-9);
  });

  it("deux anneaux différents, sauf un objet détenu en deux exemplaires et non unique", () => {
    const rings = (copies: number, unique: boolean) =>
      planOwned({
        items: [item("10", armor(11, 0), { str: 15 }, { copies, unique }), item("11", armor(11, 0), { str: 5 })],
        classToken: "WARRIOR",
        weights: fury,
        mode: "raid",
        worn: {},
      });
    assert.deepEqual([pick(rings(1, false), "doigts:0"), pick(rings(1, false), "doigts:1")], ["10", "11"]);
    assert.deepEqual([pick(rings(2, false), "doigts:0"), pick(rings(2, false), "doigts:1")], ["10", "10"]);
    assert.deepEqual([pick(rings(2, true), "doigts:0"), pick(rings(2, true), "doigts:1")], ["10", "11"]);
  });

  it("une arme à deux mains face à une paire d'armes, la main gauche frappant à moitié", () => {
    const run = (twoHandDps: number) =>
      planOwned({
        items: [item("20", weapon(17, 8), { dps: twoHandDps }), item("21", weapon(13), { dps: 40 }), item("22", weapon(13), { dps: 40 })],
        classToken: "WARRIOR",
        weights: fury,
        mode: "raid",
        worn: {},
      });
    // Paire : 40 × 14 + 40 × 14 × 0,5 = 840 ; deux mains : dps × 14.
    assert.deepEqual([pick(run(70), "arme"), pick(run(70), "main-gauche")], ["20", null]);
    assert.deepEqual([pick(run(50), "arme"), pick(run(50), "main-gauche")], ["21", "22"]);
  });

  it("un bonus d'ensemble fait préférer deux pièces plus faibles une à une", () => {
    const set: ItemSet = { name: "Armure de diablosaure", size: 2, bonuses: [{ count: 2, stats: { hit: 2 }, text: "Augmente vos chances de toucher de 2.0 %." }] };
    const items = [item("30", armor(1), { str: 20 }), item("31", armor(1), { str: 15 }, { set }), item("32", armor(7), { str: 20 }), item("33", armor(7), { str: 15 }, { set })];
    const plan = planOwned({ items, classToken: "WARRIOR", weights: fury, mode: "raid", worn: {} });
    // Sans l'ensemble : 40 × 2,2 = 88 ; avec : 30 × 2,2 + 2 × 25 = 116.
    assert.equal(pick(plan, "tete"), "31");
    assert.equal(pick(plan, "jambes"), "33");
    assert.ok(Math.abs(plan.best.total - 116) < 1e-9);
    assert.deepEqual(plan.best.sets, [{ name: "Armure de diablosaure", size: 2, have: 2, bonuses: [{ count: 2, text: "Augmente vos chances de toucher de 2.0 %.", active: true, value: 50, scored: true }] }]);

    // Bonus trop faible : chaque emplacement garde son meilleur objet.
    const weak: ItemSet = { ...set, bonuses: [{ count: 2, stats: { sta: 10 }, text: "+10 Endurance." }] };
    const without = planOwned({ items: items.map((entry) => (entry.stats.set ? { ...entry, stats: { ...entry.stats, set: weak } } : entry)), classToken: "WARRIOR", weights: fury, mode: "raid", worn: {} });
    assert.deepEqual([pick(without, "tete"), pick(without, "jambes")], ["30", "32"]);
  });

  it("résistance au feu : le plus de résistance d'abord, bonus d'ensemble compris, face à ce qui est porté", () => {
    const set: ItemSet = { name: "Tenue de parade de sorcier", size: 8, bonuses: [{ count: 2, stats: { fireRes: 8, frostRes: 8 }, text: "+8 à toutes les résistances." }] };
    const plan = planOwned({
      items: [
        item("40", armor(16, 1), { fireRes: 16, sta: 7 }),
        item("41", armor(16, 1), { str: 30 }, { worn: true }),
        item("42", armor(10, 4), { fireRes: 25 }),
        item("43", armor(1, 4), { str: 5 }, { set }),
        item("44", armor(8, 4), { str: 5 }, { set }),
        item("45", armor(1, 4), { str: 20 }, { worn: true }),
      ],
      classToken: "WARRIOR",
      weights: fury,
      mode: "feu",
      worn: { dos: "41", tete: "45" },
    });
    assert.equal(pick(plan, "dos"), "40");
    assert.equal(pick(plan, "mains"), "42");
    assert.deepEqual([pick(plan, "tete"), pick(plan, "pieds")], ["43", "44"]);
    assert.equal(plan.best.fireRes, 16 + 25 + 8);
    assert.equal(plan.worn.fireRes, 0);
  });

  it("résistance au feu : sans objet de résistance, l'objet porté reste ; un objet porté sans valeur reste affiché", () => {
    const plan = planOwned({
      items: [item("50", armor(9, 4), { str: 30 }), item("51", armor(9, 4), { armor: 0 }, { worn: true }), item("52", armor(6, 4), { str: 3 }, { worn: true }), item("53", armor(6, 4), { str: 40 })],
      classToken: "WARRIOR",
      weights: fury,
      mode: "feu",
      worn: { poignets: "51", taille: "52" },
    });
    assert.deepEqual([pick(plan, "poignets"), pick(plan, "taille")], ["51", "52"]);
    const raid = planOwned({ items: [item("51", armor(9, 4), { armor: 0 }, { worn: true })], classToken: "WARRIOR", weights: fury, mode: "raid", worn: { poignets: "51" } });
    assert.equal(pick(raid, "poignets"), "51");
  });
});

describe("wornItemKey", () => {
  it("garde le suffixe aléatoire du lien de l'objet porté", () => {
    assert.equal(wornItemKey(7468, "|cff1eff00|Hitem:7468:0:0:0:0:0:769:0:60|h[Robe de la chouette]|h|r"), "7468:769");
    assert.equal(wornItemKey(7468, "|Hitem:7468:0:0:0:0:0:0:0:60|h[Robe]|h"), "7468");
    assert.equal(wornItemKey(7468, "|Hitem:7468:0:0:0:0:0:-36:0:60|h[Robe]|h"), "7468");
    assert.equal(wornItemKey(7468, "|Hitem:9999:0:0:0:0:0:769|h[Autre]|h"), "7468");
    assert.equal(wornItemKey(7468, null), "7468");
  });
});
