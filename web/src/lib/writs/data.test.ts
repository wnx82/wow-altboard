import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { TIER_POUCH, writRow } from "./analysis";
import { CRATES, ITEM_NAMES, TURN_INS, WRITS, ZONE_NAMES } from "./data";
import { groupWritRows, keptParams, MAX_GOAL, readWritFilter, writFilterActive, writsHref, ZONE_TONE_COUNT, zoneLabel, zoneTone } from "./view";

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
    assert.equal(filter.group, "zone");
    assert.equal(filter.house, null);
    assert.equal(readWritFilter({ group: "none" }).group, "none");
    assert.equal(readWritFilter({ group: "constructor" }).group, "zone");
    assert.equal(readWritFilter({ house: "12" }).house, 12);
    assert.equal(readWritFilter({ house: "-3" }).house, null);
    // La maison n'est pas un filtre du tableau ; la liste sans regroupement, si.
    assert.equal(writFilterActive(readWritFilter({ house: "12" })), false);
    assert.equal(writFilterActive(readWritFilter({ group: "none" })), true);
  });

  test("réputation voulue : entier positif, plafonné à tout le chemin vers Exalté ; pas un filtre du tableau", () => {
    assert.equal(readWritFilter({}).goal, null);
    assert.equal(readWritFilter({ rep: "1500" }).goal, 1_500);
    assert.equal(readWritFilter({ rep: "999999" }).goal, MAX_GOAL);
    for (const rep of ["0", "-5", "12.5", "abc", ""]) assert.equal(readWritFilter({ rep }).goal, null, rep);
    assert.equal(writFilterActive(readWritFilter({ rep: "1500" })), false);
  });

  test("adresses de la page : paramètres connus gardés, changés ou retirés", () => {
    const params = { tier: "expert", house: "12", rep: "900", evil: "x", q: ["Tisse", "autre"] };
    assert.equal(writsHref(params, { tier: "" }), "/writs?q=Tisse&house=12&rep=900");
    assert.equal(writsHref(params, { tier: "artisan" }), "/writs?q=Tisse&tier=artisan&house=12&rep=900");
    assert.equal(writsHref({}, {}), "/writs");
    assert.deepEqual(keptParams(params, ["house", "rep", "zone"]), [
      { name: "house", value: "12" },
      { name: "rep", value: "900" },
    ]);
  });

  test("regroupement par zone : ordre du tri gardé, lieux inconnus à la fin", () => {
    const rows = WRITS.map((writ) => writRow(writ, TURN_INS, { priceOf: () => null, craftOf: () => null, ownedOf: () => 0 }));
    const groups = groupWritRows(rows);
    assert.equal(groups.length, new Set(rows.map((row) => row.turnIn?.zone ?? null)).size);
    assert.equal(groups.reduce((total, group) => total + group.rows.length, 0), 150);
    assert.equal(groups.at(-1)!.zone, null);
    assert.equal(groups.at(-1)!.rows.length, WRITS.filter((writ) => writ.turnIn === null).length);
    // Première zone : celle de la première ligne ; dans chaque zone, les lignes dans l'ordre reçu.
    assert.equal(groups[0].zone, rows.find((row) => row.turnIn)!.turnIn!.zone);
    for (const group of groups) {
      const order = group.rows.map((row) => rows.indexOf(row));
      assert.deepEqual(order, [...order].sort((a, b) => a - b));
    }
  });

  test("couleur de zone : une teinte connue par zone, différente de la zone voisine par ordre alphabétique", () => {
    const zones = [...new Set(WRITS.flatMap((writ) => (writ.turnIn ? [TURN_INS[writ.turnIn].zone] : [])))].sort((a, b) =>
      zoneLabel(a).localeCompare(zoneLabel(b), "fr"),
    );
    const tones = zones.map((zone) => zoneTone(zone));
    assert.ok(tones.every((tone) => tone !== null && tone >= 0 && tone < ZONE_TONE_COUNT));
    for (let index = 1; index < tones.length; index++) assert.notEqual(tones[index], tones[index - 1]);
    assert.equal(zoneTone(null), null);
    assert.equal(zoneTone(-1), null);
  });
});
