import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CooldownRow } from "./board";
import { countRows, filterOptions, filterRows, formatCountdown, NO_BOARD_FILTER, sortRows } from "./view";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const HOUR = 3_600_000;
const SOON = 3_600;

const row = (overrides: Partial<CooldownRow>): CooldownRow => ({
  key: overrides.key ?? "k",
  characterId: 1,
  characterName: "Élodie",
  characterClass: "MAGE",
  accountId: 1,
  accountLabel: "Compte A",
  realm: "Royaume",
  groupKey: "g1",
  groupLabel: "Transmutation",
  skillLine: 171,
  professionName: "Alchimie",
  professionRank: 300,
  professionMax: 300,
  spellId: 17187,
  outputItemId: 12360,
  outputName: "Barre d'arcanite",
  outputQuantity: 1,
  iconUrl: "",
  expiresAt: null,
  observedAt: null,
  settled: "ready",
  durationSeconds: 86_400,
  cycleSeconds: 86_400,
  reagents: [],
  costCopper: null,
  saleCopper: null,
  profitCopper: null,
  profitPerDayCopper: null,
  alternatives: 0,
  spells: [17187],
  ...overrides,
});

const ready = row({ key: "ready", characterName: "Zoé", expiresAt: new Date(NOW - 2 * HOUR).toISOString(), profitCopper: 30_000, profitPerDayCopper: 30_000 });
const soon = row({ key: "soon", characterName: "Bjørn", expiresAt: new Date(NOW + 0.5 * HOUR).toISOString(), profitCopper: 50_000, profitPerDayCopper: 12_500 });
const cooling = row({ key: "cooling", characterName: "Märta", groupLabel: "Étoffe lunaire", skillLine: 197, professionName: "Couture", expiresAt: new Date(NOW + 30 * HOUR).toISOString() });
const missing = row({ key: "missing", characterName: "Noël", accountId: 2, accountLabel: "Compte B", expiresAt: new Date(NOW - HOUR).toISOString(), settled: "missing", profitCopper: -500 });
const unknown = row({ key: "unknown", characterName: "Ægir", expiresAt: null, settled: "unknown", skillLine: null, professionName: null });
const ROWS = [cooling, unknown, missing, soon, ready];

describe("tableau des cooldowns", () => {
  test("par défaut : disponibles d'abord, puis à vérifier, bientôt, en recharge, inconnus", () => {
    assert.deepEqual(
      sortRows(ROWS, "state", NOW, SOON).map((r) => r.key),
      ["ready", "missing", "soon", "cooling", "unknown"],
    );
  });

  test("tris par temps restant, prochaine disponibilité, bénéfice, nom, métier", () => {
    // Terminées à égalité (0), départagées par le nom ; fin inconnue en dernier.
    assert.deepEqual(sortRows(ROWS, "remaining", NOW, SOON).map((r) => r.key), ["missing", "ready", "soon", "cooling", "unknown"]);
    assert.deepEqual(sortRows(ROWS, "next", NOW, SOON).map((r) => r.key).slice(0, 2), ["soon", "cooling"]);
    assert.deepEqual(sortRows(ROWS, "profit", NOW, SOON).map((r) => r.key).slice(0, 3), ["soon", "ready", "missing"]);
    assert.deepEqual(sortRows(ROWS, "daily", NOW, SOON).map((r) => r.key).slice(0, 2), ["ready", "soon"]);
    // Bénéfices inconnus : en dernier, départagés par le nom (jamais NaN dans le comparateur).
    assert.deepEqual(sortRows([cooling, ready, unknown], "profit", NOW, SOON).map((r) => r.key), ["ready", "unknown", "cooling"]);
    assert.deepEqual(sortRows([unknown, cooling], "next", NOW, SOON).map((r) => r.key), ["cooling", "unknown"]);
    assert.deepEqual(sortRows(ROWS, "character", NOW, SOON).map((r) => r.characterName), ["Ægir", "Bjørn", "Märta", "Noël", "Zoé"]);
    assert.equal(sortRows(ROWS, "profession", NOW, SOON).at(-1)?.key, "unknown");
  });

  test("le temps qui passe fait changer l'état : « bientôt » devient disponible", () => {
    assert.deepEqual(sortRows(ROWS, "state", NOW + HOUR, SOON).map((r) => r.key).slice(0, 2), ["soon", "ready"]);
  });

  test("filtres : personnage sans accents, compte, métier, cooldown, disponibilité, rentabilité", () => {
    const keys = (filter: Partial<typeof NO_BOARD_FILTER>, now = NOW) => filterRows(ROWS, { ...NO_BOARD_FILTER, ...filter }, now, SOON).map((r) => r.key).sort();
    assert.deepEqual(keys({ character: "zoe" }), ["ready"]);
    assert.deepEqual(keys({ account: 2 }), ["missing"]);
    assert.deepEqual(keys({ profession: 197 }), ["cooling"]);
    assert.deepEqual(keys({ profession: "none" }), ["unknown"]);
    assert.deepEqual(keys({ group: "Étoffe lunaire" }), ["cooling"]);
    assert.deepEqual(keys({ availability: "ready" }), ["ready"]);
    assert.deepEqual(keys({ availability: "day" }), ["ready", "soon"]);
    assert.deepEqual(keys({ availability: "cooling" }), ["cooling", "soon"]);
    assert.deepEqual(keys({ availability: "attention" }), ["missing", "unknown"]);
    assert.deepEqual(keys({ profitableOnly: true }), ["ready", "soon"]);
  });

  test("compteurs : un cooldown partagé compte une fois, bénéfice des seuls disponibles rentables", () => {
    assert.deepEqual(countRows(ROWS, NOW, SOON), { ready: 1, cooling: 2, withinDay: 1, attention: 2, readyProfit: 30_000 });
    assert.deepEqual(countRows([], NOW, SOON), { ready: 0, cooling: 0, withinDay: 0, attention: 0, readyProfit: null });
  });

  test("compte à rebours", () => {
    assert.equal(formatCountdown(2 * 86_400_000 + 4 * HOUR + 59_000), "2 j 4 h");
    assert.equal(formatCountdown(86_400_000), "1 j");
    assert.equal(formatCountdown(3 * HOUR + 12 * 60_000), "3 h 12 min");
    assert.equal(formatCountdown(12 * 60_000 + 5_000), "12 min 05 s");
    assert.equal(formatCountdown(40_000), "40 s");
    assert.equal(formatCountdown(-5_000), "0 s");
  });

  test("options des filtres tirées des lignes", () => {
    const options = filterOptions(ROWS);
    assert.deepEqual(options.accounts, [
      [1, "Compte A"],
      [2, "Compte B"],
    ]);
    assert.deepEqual(options.groups, ["Étoffe lunaire", "Transmutation"]);
    assert.deepEqual(
      options.professions.map(([value]) => value),
      [171, 197, "none"],
    );
  });
});
