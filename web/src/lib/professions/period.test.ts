import assert from "node:assert/strict";
import { test } from "node:test";
import { brusselsMidnight, readStatsPeriod } from "./period";

const NOW = new Date("2026-12-01T12:00:00Z");

test("période par défaut, préréglages, valeurs inconnues", () => {
  assert.equal(readStatsPeriod({}, NOW).key, "30");
  const week = readStatsPeriod({ period: "7" }, NOW);
  assert.equal(week.from.toISOString(), "2026-11-24T12:00:00.000Z");
  assert.equal(week.to, NOW);
  assert.equal(readStatsPeriod({ period: "12" }, NOW).key, "30");
  assert.equal(readStatsPeriod({ period: ["7", "30"] }, NOW).key, "30");
});

test("période libre : jours civils de Bruxelles, fin bornée à maintenant", () => {
  const period = readStatsPeriod({ from: "2026-07-01", to: "2026-12-31" }, NOW);
  assert.equal(period.custom, true);
  assert.equal(period.from.toISOString(), "2026-06-30T22:00:00.000Z"); // heure d'été
  assert.equal(period.to.toISOString(), NOW.toISOString());
  const winter = readStatsPeriod({ from: "2026-11-02", to: "2026-11-02" }, NOW);
  assert.equal(winter.from.toISOString(), "2026-11-01T23:00:00.000Z");
  assert.equal(winter.to.toISOString(), "2026-11-02T22:59:59.999Z");
});

test("période libre invalide : la période par défaut", () => {
  for (const params of [{ from: "2026-12-05", to: "2026-11-01" }, { from: "2026-02-30", to: "2026-03-01" }, { from: "hier", to: "2026-11-01" }, { from: "2020-01-01", to: "2026-11-01" }]) {
    assert.equal(readStatsPeriod(params, NOW).custom, false, JSON.stringify(params));
  }
});

test("minuit à Bruxelles aux changements d'heure", () => {
  assert.equal(brusselsMidnight("2026-03-29").toISOString(), "2026-03-28T23:00:00.000Z");
  assert.equal(brusselsMidnight("2026-03-30").toISOString(), "2026-03-29T22:00:00.000Z");
  assert.equal(brusselsMidnight("2026-10-25").toISOString(), "2026-10-24T22:00:00.000Z");
});
