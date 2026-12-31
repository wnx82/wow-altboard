import assert from "node:assert/strict";
import { test } from "node:test";
import type { GearSlotId } from "./guide";
import type { Holding } from "@/lib/dashboard/inventory-view";
import { firstToDo, layoutSheet, ringArcs, sheetCounts, sheetState, type SheetState } from "./sheet";

const cell = (id: string, slot: GearSlotId, state: SheetState = "missing") => ({ id, slot, state });

test("les cases vont dans les colonnes du jeu, dans l'ordre de la fiche", () => {
  const sheet = layoutSheet([cell("baguette", "distance"), cell("anneau 1", "doigts"), cell("anneau 2", "doigts"), cell("mains", "mains"), cell("dos", "dos"), cell("tête", "tete"), cell("dagues", "arme"), cell("deux mains", "arme")]);
  assert.deepEqual(sheet.left.map(({ id }) => id), ["tête", "dos"]);
  assert.deepEqual(sheet.right.map(({ id }) => id), ["mains", "anneau 1", "anneau 2"]);
  assert.deepEqual(sheet.weapons.map(({ id }) => id), ["dagues", "deux mains", "baguette"]);
});

test("état d'une pièce : un objet lié à un autre personnage reste à obtenir", () => {
  const holding = {} as Holding;
  assert.equal(sheetState({ kind: "equipped" }), "worn");
  assert.equal(sheetState({ kind: "held", holding }), "held");
  assert.equal(sheetState({ kind: "transfer", holding }), "transfer");
  assert.equal(sheetState({ kind: "bound", holding }), "missing");
  assert.equal(sheetState({ kind: "missing" }), "missing");
  assert.equal(sheetState(null), "empty");
});

test("avancement : les cases vides ne comptent pas, l'anneau fait un tour", () => {
  const counts = sheetCounts([cell("a", "tete", "worn"), cell("b", "cou", "held"), cell("c", "dos"), cell("d", "torse"), cell("e", "main-gauche", "empty")]);
  assert.deepEqual(counts.map(({ count }) => count), [1, 1, 0, 2]);
  assert.deepEqual(ringArcs(counts), [
    { state: "worn", start: 0, length: 25 },
    { state: "held", start: 25, length: 25 },
    { state: "missing", start: 50, length: 50 },
  ]);
  assert.deepEqual(ringArcs(sheetCounts([])), []);
});

test("case ouverte à l'arrivée : à équiper, puis à recevoir, puis à obtenir", () => {
  const worn = cell("porté", "tete", "worn");
  const missing = cell("manque", "cou");
  const transfer = cell("chez un autre", "dos", "transfer");
  const held = cell("en banque", "torse", "held");
  assert.equal(firstToDo([worn, missing, transfer, held])?.id, "en banque");
  assert.equal(firstToDo([worn, missing, transfer])?.id, "chez un autre");
  assert.equal(firstToDo([worn, missing])?.id, "manque");
  assert.equal(firstToDo([worn])?.id, "porté");
  assert.equal(firstToDo([]), null);
});
