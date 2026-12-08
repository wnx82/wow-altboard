import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { MAX_IMPORT_LINES } from "./limits";
import { parsePlan } from "./parse";

// Plan tel que l'utilisateur le colle depuis son document de suivi, tableaux annexes compris.
const SHEET = `Compte Aedot
Classe Métier 1 Métier 2
Démoniste Couture Dépeçage
Druide Alchimie Herboristerie
Mage Couture Enchantement
Chasseur Travail du cuir Dépeçage

Compte Aekiss
Classe\tMétier 1\tMétier 2
Prêtre\tAlchimie\tHerboristerie
Chaman\tAlchimie\tTravail du cuir

Suivi des points d'héritage
Compte Aedot1/6 points

Métier à 150 Aedot Aekiss
Couture [x] Démoniste [ ] Mage
Points restants sur les deux comptes
10
Étoffe lunaire 3 2 5`;

describe("plan collé", () => {
  test("lignes de personnages par compte ; titres et tableaux annexes ignorés", () => {
    const plan = parsePlan(SHEET);
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(
      plan.sections.map((section) => [section.account, section.lines.map((line) => [line.classToken, ...line.professions])]),
      [
        [
          "Aedot",
          [
            ["WARLOCK", 197, 393],
            ["DRUID", 171, 182],
            ["MAGE", 197, 333],
            ["HUNTER", 165, 393],
          ],
        ],
        [
          "Aekiss",
          [
            ["PRIEST", 171, 182],
            ["SHAMAN", 171, 165],
          ],
        ],
      ],
    );
    // « Compte Aedot1/6 points » ouvre une partie vide : elle disparaît sans erreur.
    assert.deepEqual(plan.ignored, ["« Suivi des points d'héritage »", "« Métier à 150 Aedot Aekiss »", "« Couture [x] Démoniste [ ] Mage »", "« Points restants sur les deux comptes »", "« 10 »", "« Étoffe lunaire 3 2 5 »"]);
  });

  test("accents, majuscules, noms anglais, formes féminines et métier absent", () => {
    const plan = parsePlan("PRETRESSE alchimie\nwarlock Tailoring Skinning\nChasseresse - Dépeçage\nGuerrier\nchasseur de démons");
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(
      plan.sections[0].lines.map((line) => [line.classToken, ...line.professions]),
      [["PRIEST", 171], ["WARLOCK", 197, 393], ["HUNTER", 393], ["WARRIOR"], ["DEMONHUNTER"]],
    );
    assert.equal(plan.sections[0].account, null);
  });

  test("métier inconnu, en double ou de trop : erreur avec le numéro de ligne", () => {
    assert.deepEqual(parsePlan("Mage Couture Cuisinier").errors, ["Ligne 1 : métier inconnu dans « Mage Couture Cuisinier »."]);
    assert.deepEqual(parsePlan("\nMage Couture Couture").errors, ["Ligne 2 : le même métier deux fois dans « Mage Couture Couture »."]);
    assert.deepEqual(parsePlan("Mage Couture Enchantement Alchimie").errors, ["Ligne 1 : plus de deux métiers dans « Mage Couture Enchantement Alchimie »."]);
    // « Mageux » n'est pas « Mage » suivi d'un métier : la ligne est ignorée.
    assert.deepEqual(parsePlan("Mageux Couture").ignored, ["« Mageux Couture »"]);
  });

  test("un plan trop long est refusé", () => {
    const plan = parsePlan(Array.from({ length: MAX_IMPORT_LINES + 2 }, () => "Mage Couture").join("\n"));
    assert.deepEqual(plan.errors, [`Plus de ${MAX_IMPORT_LINES} personnages : le plan est trop long.`]);
  });
});
