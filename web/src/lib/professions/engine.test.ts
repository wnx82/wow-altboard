import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  chooseRecipe,
  cooldownState,
  DEFAULT_ENGINE_OPTIONS,
  liveState,
  observedCycles,
  profitPerDay,
  projectedUses,
  reagentStatus,
  settledState,
  type CooldownFacts,
} from "./engine";

const NOW = new Date("2026-12-01T12:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
const facts = (overrides: Partial<CooldownFacts> = {}): CooldownFacts => ({
  expiresAt: at(-2),
  trackerSeenAt: at(-1),
  characterSeenAt: at(-1.1),
  reagents: "ok",
  ...overrides,
});

describe("état d'un cooldown", () => {
  test("recharge expirée, données fraîches : disponible", () => {
    assert.equal(cooldownState(facts(), NOW), "ready");
  });

  test("recharge en cours : en recharge, puis bientôt disponible dans la dernière heure", () => {
    assert.equal(cooldownState(facts({ expiresAt: at(5) }), NOW), "cooldown");
    assert.equal(cooldownState(facts({ expiresAt: at(0.5) }), NOW), "soon");
    assert.equal(cooldownState(facts({ expiresAt: at(1) }), NOW), "soon");
  });

  test("une recharge en cours est certaine, même sur des données anciennes", () => {
    assert.equal(cooldownState(facts({ expiresAt: at(30), trackerSeenAt: at(-24 * 10) }), NOW), "cooldown");
  });

  test("jamais relevé : état inconnu, jamais disponible", () => {
    assert.equal(cooldownState(facts({ expiresAt: null }), NOW), "unknown");
    assert.equal(settledState(facts({ expiresAt: null }), NOW), "unknown");
  });

  test("jamais relevé chez un personnage suivi par Craft Tracker : probablement disponible, si le fichier est récent", () => {
    assert.equal(cooldownState(facts({ expiresAt: null, tracked: true }), NOW), "likely");
    // Les composants n'y changent rien : la disponibilité elle-même reste à vérifier.
    assert.equal(cooldownState(facts({ expiresAt: null, tracked: true, reagents: "missing" }), NOW), "likely");
    assert.equal(cooldownState(facts({ expiresAt: null, tracked: true, trackerSeenAt: at(-24 * 7 - 1) }), NOW), "unknown");
    assert.equal(cooldownState(facts({ expiresAt: null, tracked: true, trackerSeenAt: null }), NOW), "unknown");
    // Relevé une fois : la fin connue fait foi.
    assert.equal(cooldownState(facts({ tracked: true }), NOW), "ready");
  });

  test("dernier fichier Craft Tracker de plus de 7 jours : données obsolètes", () => {
    assert.equal(cooldownState(facts({ trackerSeenAt: at(-24 * 7 - 1), characterSeenAt: null }), NOW), "stale");
    assert.equal(cooldownState(facts({ trackerSeenAt: null }), NOW), "stale");
  });

  test("personnage joué après le dernier fichier et après la fin : disponibilité estimée", () => {
    assert.equal(cooldownState(facts({ trackerSeenAt: at(-10), expiresAt: at(-8), characterSeenAt: at(-3) }), NOW), "estimated");
    // Joué avant la fin de la recharge : il ne pouvait pas s'en servir.
    assert.equal(cooldownState(facts({ trackerSeenAt: at(-10), expiresAt: at(-2), characterSeenAt: at(-3) }), NOW), "ready");
    // Écart de quelques minutes entre AltBoard et Craft Tracker : toléré.
    assert.equal(cooldownState(facts({ trackerSeenAt: at(-1), characterSeenAt: new Date(at(-1).getTime() + 10 * 60_000) }), NOW), "ready");
  });

  test("disponible sans les composants : composants manquants ; composants inconnus : disponible", () => {
    assert.equal(cooldownState(facts({ reagents: "missing" }), NOW), "missing");
    assert.equal(cooldownState(facts({ reagents: "unknown" }), NOW), "ready");
    // Une recharge en cours prime sur les composants.
    assert.equal(cooldownState(facts({ reagents: "missing", expiresAt: at(3) }), NOW), "cooldown");
  });

  test("horloge du PC en avance : la fin, à l'heure du serveur de jeu, reste comparée à l'heure du site", () => {
    // Fichier daté dans le futur par un PC en avance de deux heures : il reste « frais ».
    assert.equal(cooldownState(facts({ trackerSeenAt: at(2), characterSeenAt: at(1.9) }), NOW), "ready");
  });

  test("le navigateur fait passer l'état de « en recharge » à « bientôt », puis à l'état final", () => {
    const end = at(2).getTime();
    assert.equal(liveState(end, "missing", NOW.getTime(), DEFAULT_ENGINE_OPTIONS.soonSeconds), "cooldown");
    assert.equal(liveState(end, "missing", at(1.5).getTime(), DEFAULT_ENGINE_OPTIONS.soonSeconds), "soon");
    assert.equal(liveState(end, "missing", at(2).getTime(), DEFAULT_ENGINE_OPTIONS.soonSeconds), "missing");
    assert.equal(liveState(null, "unknown", NOW.getTime(), DEFAULT_ENGINE_OPTIONS.soonSeconds), "unknown");
  });
});

describe("composants", () => {
  test("manquants, présents, inconnus", () => {
    const stock = new Map([
      [12360, 1],
      [12803, 3],
    ]);
    const have = (itemId: number) => stock.get(itemId) ?? 0;
    assert.deepEqual(reagentStatus([{ itemId: 12360, quantity: 1 }], have), { status: "ok", lines: [{ itemId: 12360, need: 1, have: 1 }] });
    assert.deepEqual(
      reagentStatus(
        [
          { itemId: 12360, quantity: 1 },
          { itemId: 12808, quantity: 2 },
        ],
        have,
      ).status,
      "missing",
    );
    assert.deepEqual(reagentStatus(null, have), { status: "unknown", lines: [] });
  });
});

describe("cooldown partagé", () => {
  test("la plus rentable des recettes faisables, sinon la plus rentable de toutes", () => {
    const arcanite = { recipe: "arcanite", profit: 50_000, craftable: false };
    const gold = { recipe: "or", profit: 2_000, craftable: true };
    const truesilver = { recipe: "vrai-argent", profit: 8_000, craftable: true };
    assert.equal(chooseRecipe([arcanite, gold, truesilver])?.recipe, "vrai-argent");
    assert.equal(chooseRecipe([arcanite, { ...gold, craftable: false }])?.recipe, "arcanite");
    // Profit inconnu : après les profits connus ; à égalité, l'ordre reçu.
    assert.equal(chooseRecipe([{ recipe: "a", profit: null, craftable: true }, { recipe: "b", profit: -10, craftable: true }])?.recipe, "b");
    assert.equal(chooseRecipe([{ recipe: "a", profit: null, craftable: false }, { recipe: "b", profit: null, craftable: false }])?.recipe, "a");
    assert.equal(chooseRecipe([]), null);
  });
});

describe("projections", () => {
  test("utilisations possibles sur 7 jours, sans durée connue : rien", () => {
    const day = 86_400;
    // Disponible maintenant, recharge d'un jour : aujourd'hui puis chaque jour, 8 en 7 jours pile.
    assert.equal(projectedUses(at(-2), day, NOW, 7 * day), 8);
    // Fin dans 30 heures, recharge de 4 jours : une utilisation dans la semaine… puis une autre au 5e jour + 30 h.
    assert.equal(projectedUses(at(30), 4 * day, NOW, 7 * day), 2);
    assert.equal(projectedUses(at(24 * 8), day, NOW, 7 * day), 0);
    assert.equal(projectedUses(at(-2), null, NOW, 7 * day), null);
    assert.equal(projectedUses(null, day, NOW, 7 * day), null);
  });

  test("profit par jour", () => {
    assert.equal(profitPerDay(40_000, 4 * 86_400), 10_000);
    assert.equal(profitPerDay(40_000, null), null);
    assert.equal(profitPerDay(null, 86_400), null);
  });

  test("cycle observé : plus court intervalle entre deux utilisations d'un même personnage", () => {
    const at = (hours: number) => new Date(Date.UTC(2026, 11, 1) + hours * 3_600_000);
    const cycles = observedCycles([
      { groupKey: "g1", characterId: 1, expiresAt: at(0) },
      { groupKey: "g1", characterId: 1, expiresAt: at(30) },
      { groupKey: "g1", characterId: 1, expiresAt: at(54) },
      // Autre personnage, même cooldown : jamais comparé aux utilisations du premier.
      { groupKey: "g1", characterId: 2, expiresAt: at(1) },
      // Doublon à 10 minutes (deux PC) : sous MIN_CYCLE_SECONDS, ignoré.
      { groupKey: "g2", characterId: 1, expiresAt: at(0) },
      { groupKey: "g2", characterId: 1, expiresAt: at(1 / 6) },
      // Une seule utilisation : aucun cycle.
      { groupKey: "g3", characterId: 1, expiresAt: at(0) },
    ]);
    assert.deepEqual([...cycles.entries()], [["g1", 24 * 3_600]]);
  });
});
