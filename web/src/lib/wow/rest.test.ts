import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateRest, formatRest, formatRestXp, restDetail, type RestSource } from "./rest";

const SEEN = "2026-12-20T08:00:00Z";
const after = (hours: number) => new Date(Date.parse(SEEN) + hours * 3_600_000);
const source = (extra: Partial<RestSource> = {}): RestSource => ({ level: 20, xpMax: 10_000, restedXp: 2_000, zone: "Les Carmines", sourceLastSeenAt: SEEN, ...extra });

test("à la déconnexion : la part du niveau relevée par l'addon", () => {
  assert.deepEqual(estimateRest(source(), after(0)), { recorded: 20, percent: 20, xp: 2_000, assumed: false });
  // Aucun repos : l'addon n'écrit pas le champ.
  const none = estimateRest(source({ restedXp: null }), after(0))!;
  assert.equal(none.percent, 0);
  assert.equal(formatRest(none), "0 %");
  // Horloge du PC en avance sur le serveur : jamais de repos perdu.
  assert.equal(estimateRest(source(), after(-1))?.percent, 20);
});

test("dans une capitale : 5 % par 8 heures, sans rien supposer", () => {
  for (const zone of ["Hurlevent", "Cité de Stormwind", "Forgefer", "Les Pitons-du-Tonnerre", "Orgrimmar"]) {
    assert.deepEqual(estimateRest(source({ zone }), after(24)), { recorded: 20, percent: 35, xp: 3_500, assumed: false }, zone);
  }
});

test("ailleurs : le même chiffre, en supposant une auberge", () => {
  const rest = estimateRest(source(), after(64))!;
  assert.deepEqual(rest, { recorded: 20, percent: 60, xp: 6_000, assumed: true });
  assert.equal(restDetail(rest), "20 % à la dernière connexion. Estimé depuis, en supposant une auberge.");
  assert.equal(estimateRest(source({ zone: null }), after(64))?.percent, 60);
});

test("points d'expérience : arrondis tant qu'ils sont estimés, exacts au maximum", () => {
  // Personnage réel : 14 XP reposés sur 17 700 à Forgefer, 61,2 heures plus tôt.
  const real = estimateRest(source({ level: 17, xpMax: 17_700, restedXp: 14, zone: "Forgefer" }), after(61.2))!;
  assert.equal(formatRest(real).replace(/\s/g, " "), "38 % · ≈ 6 800 XP");
  assert.equal(formatRestXp({ ...real, xp: 438 }), "≈ 440 XP");
  assert.equal(formatRestXp({ ...real, xp: 3 }), "≈ 10 XP");
  assert.equal(formatRestXp({ ...real, percent: 150, xp: 26_550 })!.replace(/\s/g, " "), "26 550 XP");
});

test("plafond de 150 % du niveau", () => {
  const full = estimateRest(source({ restedXp: 15_000 }), after(500))!;
  assert.deepEqual(full, { recorded: 150, percent: 150, xp: 15_000, assumed: false });
  assert.equal(restDetail(full), "Maximum atteint (150 % du niveau).");
  // Repos gardé d'un niveau plus long : jamais au-delà du plafond.
  assert.equal(estimateRest(source({ restedXp: 40_000 }), after(0))?.recorded, 150);
  // Atteint dans une auberge en neuf jours, hors auberge en plus d'un mois : la supposition ne compte plus.
  const soon = estimateRest(source(), after(24 * 10))!;
  assert.deepEqual([soon.percent, soon.assumed], [150, true]);
  assert.equal(restDetail(soon), "20 % à la dernière connexion. Maximum atteint depuis (150 % du niveau), en supposant une auberge.");
  assert.deepEqual(estimateRest(source(), after(24 * 60)), { recorded: 20, percent: 150, xp: 15_000, assumed: false });
});

test("niveau maximum ou expérience inconnue : pas de repos à montrer", () => {
  assert.equal(estimateRest(source({ level: 60, xpMax: 217_400, restedXp: null }), after(10)), null);
  assert.equal(estimateRest(source({ level: null }), after(10)), null);
  assert.equal(estimateRest(source({ xpMax: null }), after(10)), null);
  assert.equal(estimateRest(source({ xpMax: 0 }), after(10)), null);
});
