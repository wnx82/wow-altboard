import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { GearSpec } from "../gear";
import { enchantChoices, enchantScore, enchantTarget, findEnchant, isEnchantable, pickEnchant, statsText, wornEnchant } from "./enchants";
import { ENCHANTS } from "./enchants-data";
import { BIS_SPECS } from "./specs";
import { weightsOf } from "./weights";

const gear = (itemClass: 2 | 4, subclass: number, inventoryType: number): GearSpec => ({ itemClass, subclass, inventoryType, itemLevel: 63, requiredLevel: 60, allowableClass: null, bonding: 1 });
const STAFF = gear(2, 10, 17), DAGGER = gear(2, 15, 13), WAND = gear(2, 19, 26), GUN = gear(2, 3, 26), SHIELD = gear(4, 6, 14), TOME = gear(4, 0, 23), HELM = gear(4, 1, 1);

const choices = (spec: string, slot: Parameters<typeof enchantTarget>[0], item: GearSpec | undefined, over: Partial<Parameters<typeof enchantChoices>[0]> = {}) => {
  const target = enchantTarget(slot, item);
  return enchantChoices({ targets: target ? [target] : [], weights: weightsOf(spec)!, classToken: spec.split("/")[0].toUpperCase(), faction: "Alliance", recommended: null, ...over });
};
const names = (list: { name: string }[] | undefined) => (list ?? []).map((enchant) => enchant.name);

describe("ce qu'un objet offre à enchanter", () => {
  test("armure par emplacement, armes par type, rien pour la taille, les anneaux, les bijoux et les baguettes", () => {
    assert.deepEqual(enchantTarget("tete", undefined), { slot: "head", weapon: null });
    assert.deepEqual(enchantTarget("arme", STAFF), { slot: "two-hand", weapon: "staff" });
    assert.deepEqual(enchantTarget("arme", DAGGER), { slot: "one-hand", weapon: "dagger" });
    assert.deepEqual(enchantTarget("main-gauche", DAGGER), { slot: "off hand", weapon: "dagger" });
    assert.deepEqual(enchantTarget("main-gauche", SHIELD), { slot: "off hand", weapon: null });
    assert.deepEqual(enchantTarget("main-gauche", TOME), { slot: "held in off-hand", weapon: null });
    assert.deepEqual(enchantTarget("distance", GUN), { slot: "ranged", weapon: "gun" });
    for (const slot of ["taille", "doigts", "bijoux"] as const) assert.equal(isEnchantable(slot, HELM), false, slot);
    assert.equal(isEnchantable("distance", WAND), false);
    assert.equal(isEnchantable("arme", undefined), true, "arme inconnue : une arme de main s'enchante");
    assert.equal(isEnchantable("distance", undefined), false, "baguette ou relique possible : rien d'affirmé");
  });

  test("un bouclier, un objet de main gauche et une arme n'ont pas les mêmes enchantements", () => {
    const all = (slot: "main-gauche" | "arme", item: GearSpec) => {
      const found = choices("priest/holy", slot, item)!;
      return names([...found.useful, ...found.special, ...found.other, ...found.lower]);
    };
    assert.ok(all("main-gauche", SHIELD).every((name) => /bouclier|Shield|Pointe/i.test(name)), all("main-gauche", SHIELD).join(", "));
    assert.equal(all("main-gauche", TOME).length, 3);
    const dagger = all("arme", DAGGER);
    assert.ok(dagger.includes("Ench. d'arme (Pouvoir de guérison)"));
    assert.ok(!dagger.some((name) => /2M|2H/.test(name)), "une arme à une main n'a pas les enchantements d'arme à deux mains");
    assert.ok(all("arme", STAFF).some((name) => /2M/.test(name)));
  });
});

describe("classement pour une spécialisation", () => {
  test("le conseillé à part, les utiles du meilleur au moins bon, les rangs inférieurs ensemble", () => {
    const shadow = choices("priest/shadow", "arme", STAFF, { recommended: 1219580 })!;
    assert.equal(shadow.recommended?.name, "Enchantement d’arme 2M (Explosion de sort)");
    assert.equal(shadow.recommended?.effectText, "+65 Puissance des sorts");
    assert.ok(![...shadow.useful, ...shadow.lower].some((enchant) => enchant.id === 1219580), "pas répété");
    assert.ok(shadow.lower.some((enchant) => enchant.id === 22749), "+30 puissance des sorts : même effet, moins fort");
    const scores = shadow.useful.map((enchant) => enchantScore(enchant.stats, weightsOf("priest/shadow")!));
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    assert.ok(shadow.special.some((enchant) => enchant.id === 20034) && shadow.special.every((enchant) => enchant.text), "effet déclenché : décrit, pas classé");
    assert.ok(shadow.other.some((enchant) => /Force/.test(enchant.effectText)));
  });

  test("un même emplacement se classe selon la spécialisation", () => {
    const best = (spec: string, slot: "mains" | "poignets") => choices(spec, slot, undefined)!.useful[0].effectText;
    assert.equal(best("priest/shadow", "mains"), "+20 Dégâts d'ombre");
    assert.equal(best("priest/shadow", "poignets"), "+16 Puissance des sorts");
    assert.equal(best("priest/holy", "poignets"), "+24 Soins, +8 Dégâts des sorts");
    assert.equal(best("warrior/fury", "mains"), "+15 Force");
  });

  test("un bonus de métier n'est pas un effet de combat", () => {
    const gloves = choices("priest/shadow", "mains", undefined)!;
    assert.ok(gloves.other.some((enchant) => /pêche/i.test(enchant.effectText)));
    assert.deepEqual(names(gloves.special), ["Enchantement de gants (Menace)"]);
  });

  test("résistance au feu : elle seule compte", () => {
    const fire = choices("priest/shadow", "epaules", undefined, { weights: { fireRes: 1 } })!;
    assert.deepEqual(fire.useful.map((enchant) => enchant.effectText)[0], "+25 Résistance au feu");
    assert.ok(fire.useful.every((enchant) => (enchant.stats?.fireRes ?? 0) > 0));
  });

  test("effets réservés : une classe, une faction ; un conseil qui ne va pas sur l'objet est ignoré", () => {
    const has = (classToken: string) => names(choices("druid/feral-dps", "tete", undefined, { classToken })!.special).includes("Trophée tête-de-loup");
    assert.deepEqual([has("DRUID"), has("WARRIOR")], [true, false]);
    const blaze = (faction: string | null) => choices("warrior/fury", "arme", DAGGER, { faction })!.special.some((enchant) => enchant.id === 6296);
    assert.deepEqual([blaze("Alliance"), blaze("Horde"), blaze(null)], [true, false, true]);
    assert.equal(choices("priest/shadow", "arme", DAGGER, { recommended: 1219580 })!.recommended, null);
    assert.equal(choices("priest/shadow", "taille", undefined), null);
  });

  test("chaque spécialisation a un enchantement utile à chaque pièce d'armure qui en accepte", () => {
    for (const { key } of BIS_SPECS) {
      for (const slot of ["tete", "torse", "poignets", "mains", "jambes", "pieds"] as const) assert.ok(choices(key, slot, undefined)!.useful.length > 0, `${key} ${slot}`);
    }
  });
});

describe("effets et catalogue", () => {
  test("caractéristiques écrites en français", () => {
    assert.equal(statsText({ spellPower: 6, armor: 40 }), "+6 Puissance des sorts, +40 Armure");
    assert.equal(statsText({ str: 4, agi: 4, sta: 4, int: 4, spi: 4 }), "+4 à toutes les caractéristiques");
    assert.equal(statsText({ fireRes: 5, natureRes: 5, frostRes: 5, shadowRes: 5, arcaneRes: 5 }), "+5 à toutes les résistances");
    assert.equal(findEnchant(22844)?.effectText, "+8 Puissance des sorts", "autant de soins que de dégâts");
    assert.equal(statsText({ healing: 55, spellDamage: 19 }), "+55 Soins, +19 Dégâts des sorts");
    assert.equal(statsText({ haste: 1 }), "+1 % hâte");
  });

  test("les soins purs ne comptent pas pour un lanceur de dégâts", () => {
    const stats = { healing: 55, spellDamage: 19 };
    assert.equal(enchantScore(stats, weightsOf("priest/shadow")!), 19);
    assert.equal(enchantScore(stats, weightsOf("priest/holy")!), 55);
  });

  test("enchantement d'un objet porté retrouvé par son effet, à son emplacement", () => {
    const croisade = ENCHANTS["20034"].effect;
    assert.equal(wornEnchant(croisade, enchantTarget("arme", STAFF))?.name, "Ench. d'arme (Croisé)");
    assert.equal(wornEnchant(999_999, null), null);
    // Un même effet sert plusieurs emplacements : celui de l'objet l'emporte.
    const shared = Object.entries(ENCHANTS).find(([, data]) => data.slots[0] === "feet" && Object.values(ENCHANTS).some((other) => other.effect === data.effect && !other.slots.includes("feet")))!;
    assert.ok(wornEnchant(shared[1].effect, enchantTarget("pieds", undefined))!.slots.includes("feet"));
  });

  test("chaque enchantement a un nom, un emplacement, un effet lisible et une source", () => {
    const slots = new Set(["head", "neck", "shoulder", "back", "chest", "wrist", "hands", "legs", "feet", "one-hand", "two-hand", "main hand", "off hand", "held in off-hand", "ranged"]);
    assert.ok(Object.keys(ENCHANTS).length > 200);
    for (const id of Object.keys(ENCHANTS)) {
      const enchant = findEnchant(Number(id))!;
      assert.ok(enchant.name !== "" && !/^\[|<|&\w+;/.test(enchant.name + enchant.effectText), id);
      assert.ok(enchant.effectText !== "" && !/undefined|NaN|\$/.test(enchant.effectText), `${id} ${enchant.effectText}`);
      assert.ok(enchant.slots.length > 0 && enchant.slots.every((slot) => slots.has(slot)), id);
      assert.notEqual(enchant.from.title, "Source inconnue", id);
    }
    assert.equal(findEnchant(null), null);
    assert.equal(findEnchant(1), null);
  });
});

test("enchantement retenu : le choix s'il va sur l'objet, sinon le conseil", () => {
  const staff = choices("priest/shadow", "arme", STAFF, { recommended: 1219580 });
  assert.equal(pickEnchant(staff, null)?.id, 1219580);
  assert.equal(pickEnchant(staff, 22749)?.id, 22749, "même un rang inférieur, moins cher");
  assert.equal(pickEnchant(staff, 22844)?.id, 1219580, "un arcanum ne va pas sur une arme");
  assert.equal(pickEnchant(choices("priest/shadow", "arme", STAFF), null), null);
  assert.equal(pickEnchant(null, 22749), null);
});
