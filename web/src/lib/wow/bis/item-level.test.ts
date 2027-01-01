import assert from "node:assert/strict";
import { test } from "node:test";
import type { GearSlotId } from "./guide";
import { averageItemLevel, type LeveledPiece } from "./item-level";

const ARMOR: GearSlotId[] = ["tete", "cou", "epaules", "dos", "torse", "poignets", "mains", "taille", "jambes", "pieds", "doigts", "doigts", "bijoux", "bijoux"];
const armor = (level: number | null): LeveledPiece[] => ARMOR.map((slot) => ({ slot, level, inventoryType: null }));
const weapon = (slot: GearSlotId, level: number | null, inventoryType: number, subclass = 0): LeveledPiece => ({ slot, level, inventoryType, subclass });
const average = (pieces: LeveledPiece[]) => averageItemLevel(pieces).average;

test("seize places : une arme à deux mains compte double, comme une arme dans chaque main", () => {
  assert.equal(average([...armor(60), weapon("arme", 60, 17)]), 60);
  assert.equal(average([...armor(60), weapon("arme", 50, 13), weapon("main-gauche", 70, 23)]), 60);
  assert.equal(average([...armor(60), weapon("arme", 60, 13)]), (15 * 60) / 16, "main gauche vide : zéro");
  assert.equal(average([...armor(60), weapon("arme", 60, 17), weapon("main-gauche", 60, 14)]), 60, "main gauche impossible à côté d'une arme à deux mains");
});

test("armes : seules les meilleures comptent, un arc double, une baguette simple", () => {
  // Personnages relevés par l'addon : chasseur 7,125, prêtresse 5,375, porteuse d'un bâton 17,1875.
  const sum = (total: number): LeveledPiece[] => [{ slot: "torse", level: total, inventoryType: 5 }];
  assert.equal(average([...sum(88), weapon("arme", 9, 13), weapon("distance", 13, 26, 3)]), 7.125);
  assert.equal(average([...sum(71), weapon("arme", 8, 13), weapon("distance", 15, 26, 19)]), 5.375);
  assert.equal(average([...sum(221), weapon("arme", 27, 17), weapon("distance", 22, 26, 19)]), 17.1875);
});

test("niveau inconnu : la pièce et sa place sortent de la moyenne, et c'est dit", () => {
  assert.deepEqual(averageItemLevel([...armor(60).slice(1), { slot: "tete", level: null, inventoryType: 1 }, weapon("arme", 60, 17)]), { average: 60, unknown: 1 });
  assert.deepEqual(averageItemLevel([...armor(60), weapon("arme", null, 17)]), { average: 60, unknown: 1 });
  assert.deepEqual(averageItemLevel([...armor(60), weapon("arme", 60, 17), weapon("distance", null, 26, 19)]), { average: 60, unknown: 1 });
  assert.deepEqual(averageItemLevel([]), { average: null, unknown: 0 });
  assert.deepEqual(averageItemLevel(armor(null)), { average: null, unknown: 14 });
});

test("une pièce de trop à un emplacement ne compte pas", () => {
  assert.equal(average([...armor(60), { slot: "torse", level: 90, inventoryType: 5 }, weapon("arme", 60, 17), weapon("arme", 90, 13)]), 60);
});
