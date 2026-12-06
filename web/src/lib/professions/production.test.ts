import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { BoardGroup, CooldownRow } from "./board";
import { cheapestQuote, compareCooldownRecipes, planProduction, professionsToLevel, shoppingList, type Holder, type RecipeInput } from "./production";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const HOUR = 3_600_000;
const SOON = 3_600;
const past = new Date(NOW - HOUR).toISOString();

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
  expiresAt: past,
  observedAt: null,
  settled: "ready",
  durationSeconds: null,
  cycleSeconds: null,
  reagents: [],
  costCopper: null,
  saleCopper: null,
  profitCopper: null,
  profitPerDayCopper: null,
  alternatives: 0,
  spells: [17187],
  ...overrides,
});

const THORIUM = 12359;
const CRISTAL = 12363;
const reagents = (thorium: number, cristal: number) => [
  { itemId: THORIUM, name: "Barre de thorium", need: thorium, have: 0 },
  { itemId: CRISTAL, name: "Cristal des arcanes", need: cristal, have: 0 },
];

describe("centre de production", () => {
  test("qui connecter : bénéfice disponible d'abord ; recharge en cours ou état inconnu exclus", () => {
    const rows = [
      row({ key: "a", characterId: 1, characterName: "Élodie", profitCopper: 20_000 }),
      row({ key: "b", characterId: 2, characterName: "Zoé", profitCopper: 90_000 }),
      row({ key: "c", characterId: 3, characterName: "Märta", expiresAt: new Date(NOW + 5 * HOUR).toISOString(), profitCopper: 500_000 }),
      row({ key: "d", characterId: 4, characterName: "Noël", expiresAt: null, settled: "unknown" }),
      row({ key: "e", characterId: 1, characterName: "Élodie", groupKey: "g2", groupLabel: "Étoffe lunaire", profitCopper: 40_000, settled: "estimated" }),
    ];
    const plans = planProduction(rows, NOW, SOON, () => [], () => null);
    assert.deepEqual(
      plans.map((plan) => [plan.characterName, plan.profit, plan.actions.map((action) => action.row.key)]),
      [
        ["Zoé", 90_000, ["b"]],
        ["Élodie", 60_000, ["e", "a"]],
      ],
    );
  });

  test("composants : d'abord l'artisan, puis la poste (même royaume, même camp), sinon l'achat ; jamais compté deux fois", () => {
    const holders: Record<number, Holder[]> = {
      [THORIUM]: [
        { characterId: 1, name: "Élodie", realm: "Royaume", faction: "Alliance", quantity: 1 },
        { characterId: 5, name: "Bjørn", realm: "Royaume", faction: "Alliance", quantity: 1 },
        { characterId: 6, name: "Horde", realm: "Royaume", faction: "Horde", quantity: 9 },
        { characterId: 7, name: "Ailleurs", realm: "Autre", faction: "Alliance", quantity: 9 },
      ],
      [CRISTAL]: [],
    };
    const rows = [
      row({ key: "a", reagents: reagents(2, 1), profitCopper: 10 }),
      row({ key: "b", groupKey: "g2", reagents: reagents(1, 0), profitCopper: 5 }),
    ];
    const [plan] = planProduction(rows, NOW, SOON, (itemId) => holders[itemId] ?? [], (id) => (id === 1 ? "Alliance" : null));
    const [first, second] = plan.actions;
    assert.deepEqual(first.own, [{ itemId: THORIUM, name: "Barre de thorium", quantity: 1 }]);
    assert.deepEqual(first.transfers, [{ itemId: THORIUM, name: "Barre de thorium", quantity: 1, fromCharacterId: 5, fromName: "Bjørn" }]);
    assert.deepEqual(first.purchases, [{ itemId: CRISTAL, name: "Cristal des arcanes", quantity: 1 }]);
    // Le thorium d'Élodie et de Bjørn est déjà réservé : le second cooldown doit l'acheter.
    assert.deepEqual(second.own, []);
    assert.deepEqual(second.transfers, []);
    assert.deepEqual(second.purchases, [{ itemId: THORIUM, name: "Barre de thorium", quantity: 1 }]);
  });

  test("liste de courses consolidée : quantités cumulées, prix le moins cher, prix inconnus comptés à part", () => {
    const rows = [
      row({ key: "a", characterId: 1, characterName: "Élodie", reagents: reagents(1, 1), profitCopper: 10 }),
      row({ key: "b", characterId: 2, characterName: "Zoé", reagents: reagents(2, 0), profitCopper: 20 }),
    ];
    const plans = planProduction(rows, NOW, SOON, () => [], () => null);
    const list = shoppingList(plans, (itemId) => (itemId === THORIUM ? cheapestQuote(25_000, 30_000) : null));
    assert.deepEqual(list.lines, [
      { itemId: THORIUM, name: "Barre de thorium", quantity: 3, unit: 25_000, source: "marchand", total: 75_000, for: ["Zoé", "Élodie"] },
      { itemId: CRISTAL, name: "Cristal des arcanes", quantity: 1, unit: null, source: null, total: null, for: ["Élodie"] },
    ]);
    assert.equal(list.total, 75_000);
    assert.equal(list.unpriced, 1);
  });

  test("prix d'achat : marchand s'il ne coûte pas plus cher, sinon hôtel des ventes, sinon rien", () => {
    assert.deepEqual(cheapestQuote(100, 200), { unit: 100, source: "marchand" });
    assert.deepEqual(cheapestQuote(300, 200), { unit: 200, source: "hôtel des ventes" });
    assert.deepEqual(cheapestQuote(undefined, null), null);
    assert.deepEqual(cheapestQuote(50, null), { unit: 50, source: "marchand" });
  });

  test("choix de la transmutation : la plus rentable du cooldown partagé, par jour au cycle observé", () => {
    const groups: BoardGroup[] = [
      { key: "g1", label: "Transmutation", skillLine: 171, durationSeconds: 82_800, cycleSeconds: 86_400, spells: [11479, 17187], recipes: [{ spellId: 11479, label: "Transmutation" }, { spellId: 17187, label: "Transmutation" }] },
      { key: "s99", label: "Élixir", skillLine: 171, durationSeconds: null, cycleSeconds: null, spells: [99], recipes: [{ spellId: 99, label: "Élixir" }] },
    ];
    const input = (spellId: number, outputName: string, profit: number | null): RecipeInput => ({
      spellId,
      skillLine: 171,
      outputName,
      outputQuantity: 1,
      cost: null,
      net: null,
      profit,
      margin: null,
      confidence: 80,
      knownBy: ["Élodie"],
    });
    const options = compareCooldownRecipes([input(11479, "Barre de fer", 1_000), input(17187, "Barre d'arcanite", 225_000), input(99, "Élixir", null), input(12000, "Mithril", -50)], groups);
    assert.deepEqual(
      options.map((option) => [option.outputName, option.groupKey, option.best, option.perDay, option.perWeek]),
      [
        ["Élixir", null, false, null, null],
        ["Mithril", null, false, null, null],
        ["Barre d'arcanite", "g1", true, 225_000, 1_575_000],
        ["Barre de fer", "g1", false, 1_000, 7_000],
      ],
    );
  });

  test("métiers à monter : plafond observé, jamais codé en dur ; palier atteint signalé", () => {
    const learner = (id: number, name: string, rank: number | null, maxRank: number | null) => ({
      id,
      name,
      class: null,
      account: { label: "A" },
      professions: [{ skillLine: 171, name: "Alchimie", rank, maxRank, isPrimary: true }],
    });
    const entries = professionsToLevel([learner(1, "Élodie", 300, 300), learner(2, "Zoé", 150, 150), learner(3, "Noël", 80, 150), learner(4, "Inconnu", null, null)]);
    assert.deepEqual(
      entries.map((entry) => [entry.characterName, entry.rank, entry.cap, entry.needsTrainer]),
      [
        ["Noël", 80, 300, false],
        ["Zoé", 150, 300, true],
      ],
    );
  });
});
