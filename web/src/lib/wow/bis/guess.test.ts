import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { guessSpec, type SpecClues } from "./guess";
import { BIS_SPECS } from "./specs";

const clues = (over: Partial<SpecClues> = {}): SpecClues => ({ level: 60, spellPower: null, healing: null, attackPower: null, defense: null, weapon: null, ...over });
const key = (classToken: string, over: Partial<SpecClues> = {}) => guessSpec(classToken, clues(over))?.spec.key;
const weapon = (subclass: number) => ({ weapon: { itemClass: 2, subclass } });

describe("spécialisation supposée", () => {
  test("soigneur ou lanceur de dégâts, d'après l'écart entre soins et puissance des sorts", () => {
    const healer = { spellPower: 283, healing: 672, attackPower: 160 };
    assert.deepEqual(["PRIEST", "PALADIN", "SHAMAN", "DRUID"].map((name) => key(name, healer)), ["priest/holy", "paladin/holy", "shaman/restoration", "druid/restoration"]);
    assert.equal(guessSpec("PRIEST", clues(healer))?.clue, "d'après ses statistiques : 672 en soins pour 283 en puissance des sorts");
    const caster = { spellPower: 400, healing: 400, attackPower: 160 };
    assert.deepEqual(["PRIEST", "PALADIN", "SHAMAN", "DRUID"].map((name) => key(name, caster)), ["priest/shadow", "paladin/shockadin", "shaman/elemental", "druid/balance"]);
  });

  test("combattant malgré un peu de puissance des sorts ; tank d'après la défense au-delà du niveau", () => {
    const fighter = { spellPower: 40, healing: 40, attackPower: 900 };
    assert.deepEqual(["PALADIN", "SHAMAN", "DRUID"].map((name) => key(name, fighter)), ["paladin/retribution", "shaman/enhancement", "druid/feral-dps"]);
    const tank = { attackPower: 700, defense: 345 };
    assert.deepEqual(["WARRIOR", "PALADIN", "DRUID"].map((name) => key(name, tank)), ["warrior/protection", "paladin/protection", "druid/feral-tank"]);
    assert.equal(key("WARRIOR", { defense: 300 }), "warrior/fury", "défense de tout personnage de niveau 60");
    assert.equal(key("PRIEST", { defense: 345 }), "priest/shadow", "un prêtre n'est pas un tank");
  });

  test("guerrier et voleur d'après l'arme", () => {
    assert.deepEqual([8, 10, 7].map((subclass) => key("WARRIOR", weapon(subclass))), ["warrior/arms", "warrior/arms", "warrior/fury"]);
    assert.deepEqual([15, 7].map((subclass) => key("ROGUE", weapon(subclass))), ["rogue/assassination", "rogue/combat"]);
  });

  test("sans indice : un choix par défaut annoncé comme tel, pour chaque classe qui a des listes", () => {
    for (const classToken of new Set(BIS_SPECS.map((spec) => spec.classToken))) {
      const guess = guessSpec(classToken, clues({ level: null }));
      assert.equal(guess?.spec.classToken, classToken);
      assert.equal(guess?.clue, null, classToken);
    }
    assert.equal(guessSpec("DEATHKNIGHT", clues()), null);
    assert.equal(guessSpec(null, clues()), null);
  });
});
