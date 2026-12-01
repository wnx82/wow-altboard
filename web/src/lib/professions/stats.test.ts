import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { rankChanges, summarizeUses, type RecipeValue, type UseFact } from "./stats";

const DAY = 86_400_000;
const START = Date.parse("2026-11-01T11:00:00Z");
const at = (days: number) => new Date(START + days * DAY);
const use = (characterId: number, days: number, spellId = 17187, groupKey = "g1"): UseFact => ({
  characterId,
  groupKey,
  spellId,
  // Fin de recharge un jour après l'utilisation ; fichier écrit une heure après l'utilisation.
  expiresAt: at(days + 1),
  observedAt: new Date(at(days).getTime() + 3_600_000),
});
const VALUES: Record<number, RecipeValue> = { 17187: { outputQuantity: 1, value: 900_000, cost: 630_000, profit: 270_000 } };

describe("statistiques des cooldowns", () => {
  test("utilisations, quantités, valeur et bénéfice de la période ; prix inconnus comptés à part", () => {
    const history = [use(1, 0), use(1, 1), use(1, 2), use(2, 1, 11479), use(1, -5)];
    const summary = summarizeUses(history, { from: at(0), to: at(10) }, at(10), () => DAY / 1000, (spellId) => VALUES[spellId]);
    assert.deepEqual(summary.totals, { uses: 4, quantity: 3, value: 2_700_000, cost: 1_890_000, profit: 810_000, unpriced: 1 });
    assert.equal(summary.days.length, 11);
    assert.equal(summary.days[0].uses, 1);
    assert.equal(summary.days[1].uses, 2);
  });

  test("taux d'utilisation, inactivité et cooldowns oubliés au cycle observé", () => {
    // Utilisé aux jours 0, 1, 2 puis 6 : prêt aux jours 3 à 6 (oublié 3 jours), et depuis le jour 7.
    const history = [use(1, 0), use(1, 1), use(1, 2), use(1, 6)];
    const summary = summarizeUses(history, { from: at(0), to: at(10) }, at(10), () => DAY / 1000, (spellId) => VALUES[spellId]);
    const [pair] = summary.pairs;
    assert.equal(pair.uses, 4);
    // Fenêtre : du premier relevé (jour 0 + 1 h) au jour 10 → 9 cycles entiers possibles.
    assert.equal(pair.possible, 9);
    assert.equal(Number(pair.utilization!.toFixed(3)), Number((4 / 9).toFixed(3)));
    assert.equal(pair.idleSeconds, (3 + 3) * DAY / 1000);
    assert.equal(pair.forgotten, 2);
  });

  test("jamais moins d'occasions que d'utilisations relevées", () => {
    // Deux utilisations relevées en un peu plus d'un cycle : deux occasions, pas une, et 100 %.
    const history = [use(1, 0), use(1, 1)];
    const summary = summarizeUses(history, { from: at(0), to: at(10) }, new Date(at(1).getTime() + 7_200_000), () => DAY / 1000, (spellId) => VALUES[spellId]);
    assert.equal(summary.pairs[0].possible, 2);
    assert.equal(summary.pairs[0].utilization, 1);
  });

  test("sans cycle mesuré : ni taux, ni inactivité, jamais inventés", () => {
    const summary = summarizeUses([use(1, 0)], { from: at(0), to: at(10) }, at(10), () => null, (spellId) => VALUES[spellId]);
    assert.equal(summary.pairs[0].utilization, null);
    assert.equal(summary.pairs[0].idleSeconds, null);
    assert.equal(summary.pairs[0].forgotten, null);
  });

  test("inactivité coupée aux bornes de la période", () => {
    // Prêt depuis le jour 1 ; période du jour 5 au jour 7 : 2 jours d'inactivité dans la période.
    const summary = summarizeUses([use(1, 0)], { from: at(5), to: at(7) }, at(10), () => DAY / 1000, (spellId) => VALUES[spellId]);
    assert.equal(summary.pairs[0].uses, 0);
    assert.equal(summary.pairs[0].idleSeconds, 2 * DAY / 1000);
    assert.equal(summary.totals.uses, 0);
  });

  test("évolution des rangs depuis le dernier relevé antérieur à la période", () => {
    const changes = rankChanges(
      [
        { characterId: 1, professions: [{ skillLine: 171, name: "Alchimie", rank: 250 }] },
        { characterId: 2, professions: [{ skillLine: 197, name: "Couture", rank: 75 }] },
      ],
      [
        { id: 1, professions: [{ skillLine: 171, name: "Alchimie", rank: 280, maxRank: 300, isPrimary: true }] },
        { id: 2, professions: [
          { skillLine: 197, name: "Couture", rank: 75, maxRank: 150, isPrimary: true },
          { skillLine: 185, name: "Cuisine", rank: 10, maxRank: 75, isPrimary: false },
        ] },
        { id: 3, professions: [{ skillLine: 171, name: "Alchimie", rank: 5, maxRank: 75, isPrimary: true }] },
      ],
    );
    assert.deepEqual(
      changes.map((change) => [change.characterId, change.name, change.before, change.after]),
      [
        [1, "Alchimie", 250, 280],
        [2, "Cuisine", null, 10],
      ],
    );
  });
});
