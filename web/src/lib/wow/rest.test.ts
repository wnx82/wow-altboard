import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateRest, formatRest, restDetail, type RestSource } from "./rest";

const SEEN = "2026-12-20T08:00:00Z";
const after = (hours: number) => new Date(Date.parse(SEEN) + hours * 3_600_000);
const source = (extra: Partial<RestSource> = {}): RestSource => ({ level: 20, xpMax: 10_000, restedXp: 2_000, zone: "Les Carmines", sourceLastSeenAt: SEEN, ...extra });

test("à la déconnexion : la part du niveau relevée par l'addon", () => {
  assert.deepEqual(estimateRest(source(), after(0)), { recorded: 20, low: 20, high: 20, capital: false });
  // Aucun repos : l'addon n'écrit pas le champ.
  assert.equal(estimateRest(source({ restedXp: null }), after(0))?.high, 0);
  // Horloge du PC en avance sur le serveur : jamais de repos perdu.
  assert.equal(estimateRest(source(), after(-1))?.low, 20);
});

test("dans une capitale : 5 % par 8 heures, sans fourchette", () => {
  for (const zone of ["Hurlevent", "Cité de Stormwind", "Forgefer", "Les Pitons-du-Tonnerre", "Orgrimmar"]) {
    assert.deepEqual(estimateRest(source({ zone }), after(24)), { recorded: 20, low: 35, high: 35, capital: true }, zone);
  }
});

test("ailleurs : du gain hors auberge à celui d'une auberge", () => {
  const rest = estimateRest(source(), after(64))!;
  assert.deepEqual(rest, { recorded: 20, low: 30, high: 60, capital: false });
  assert.equal(formatRest(rest), "30 à 60 %");
  assert.match(restDetail(rest), /^20 % à la dernière connexion\..*30 % hors auberge, 60 % dans une auberge/);
  assert.equal(estimateRest(source({ zone: null }), after(64))?.low, 30);
});

test("plafond de 150 % du niveau", () => {
  const full = estimateRest(source({ restedXp: 15_000 }), after(500))!;
  assert.deepEqual(full, { recorded: 150, low: 150, high: 150, capital: false });
  assert.equal(formatRest(full), "150 %");
  assert.equal(restDetail(full), "Maximum atteint (150 % du niveau).");
  // Repos gardé d'un niveau plus long : jamais au-delà du plafond.
  assert.equal(estimateRest(source({ restedXp: 40_000 }), after(0))?.recorded, 150);
  assert.deepEqual(estimateRest(source(), after(24 * 60)), { recorded: 20, low: 150, high: 150, capital: false });
});

test("niveau maximum ou expérience inconnue : pas de repos à montrer", () => {
  assert.equal(estimateRest(source({ level: 60, xpMax: 217_400, restedXp: null }), after(10)), null);
  assert.equal(estimateRest(source({ level: null }), after(10)), null);
  assert.equal(estimateRest(source({ xpMax: null }), after(10)), null);
  assert.equal(estimateRest(source({ xpMax: 0 }), after(10)), null);
});
