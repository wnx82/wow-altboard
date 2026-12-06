import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { TIER_POUCH } from "./analysis";
import { CRATES, ITEM_NAMES, TURN_INS, WRITS, ZONE_NAMES } from "./data";
import { readWritFilter } from "./view";

// Cohérence du fichier généré par tools/make-writs-data.mjs.

describe("données des commissions", () => {
  test("150 commissions, chacune une quête distincte, un objet nommé et un lieu connu ou absent", () => {
    assert.equal(WRITS.length, 150);
    assert.equal(new Set(WRITS.map((writ) => writ.id)).size, 150);
    assert.equal(new Set(WRITS.map((writ) => writ.quest)).size, 150);
    for (const writ of WRITS) {
      assert.ok(ITEM_NAMES[writ.id], `commission ${writ.id} sans nom`);
      assert.ok(ITEM_NAMES[writ.item], `objet ${writ.item} sans nom`);
      assert.ok(writ.count >= 1 && writ.professions.length >= 1);
      if (writ.turnIn !== null) assert.ok(TURN_INS[writ.turnIn], `lieu ${writ.turnIn} absent`);
    }
    assert.ok(WRITS.filter((writ) => writ.turnIn !== null).length >= 140);
  });

  test("lieux dans une zone nommée, coordonnées sur la carte", () => {
    for (const [key, place] of Object.entries(TURN_INS)) {
      assert.ok(ZONE_NAMES[place.zone], `zone ${place.zone} de ${key}`);
      assert.ok(place.x > 0 && place.x < 100 && place.y > 0 && place.y < 100, key);
    }
  });

  test("caisses : quatre niveaux, chaque livraison nommée ; bourses nommées", () => {
    assert.equal(CRATES.length, 30);
    for (const crate of CRATES) {
      assert.ok(ITEM_NAMES[crate.id] && crate.bundles.length > 0);
      for (const [itemId] of crate.bundles) assert.ok(ITEM_NAMES[itemId], `matériau ${itemId}`);
    }
    for (const { itemId } of Object.values(TIER_POUCH)) assert.ok(ITEM_NAMES[itemId]);
  });

  test("les gants, la robe et le masque en tisse-ombre sont des commissions de couture", () => {
    const shadoweave = WRITS.filter((writ) => /tisse-ombre/i.test(ITEM_NAMES[writ.item][0])).map((writ) => [writ.tier, writ.professions[0]]);
    assert.deepEqual(shadoweave, [
      ["expert", "tailoring"],
      ["expert", "tailoring"],
      ["artisan", "tailoring"],
    ]);
  });

  test("filtres de l'adresse : valeurs inconnues ignorées", () => {
    const filter = readWritFilter({ tier: "expert", prof: "toString", zone: "1443", craft: "1", sort: "constructor", q: " Tisse " });
    assert.equal(filter.tier, "expert");
    assert.equal(filter.profession, null);
    assert.equal(filter.zone, 1443);
    assert.equal(filter.craftable, true);
    assert.equal(filter.sort, "cost");
    assert.equal(filter.text.raw, "Tisse");
    assert.equal(readWritFilter({ zone: "0" }).zone, null);
  });
});
