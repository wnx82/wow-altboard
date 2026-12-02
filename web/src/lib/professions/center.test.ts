import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import * as t from "@/db/schema";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { listCharacters } from "@/lib/dashboard/queries";
import { loadEconomy } from "@/lib/economy/load";
import { processSync } from "@/lib/sync/process";
import { loadCooldownBoard } from "./board";
import { loadProductionCenter } from "./center";
import { loadCooldownStats } from "./stats";
import { cooldownDocument, FILE_AT, HOUR, NOW, unix, ZOE } from "./test-document";

// Page Production et statistiques, lues depuis la base de test après de vraies synchronisations du
// document fictif des métiers.

let database: TestDatabase;
const LATER = new Date(NOW.getTime() + 24 * HOUR * 1000);

describe("centre de production", () => {
  before(async () => {
    database = await openTestDatabase();
    await database.reset();
    const { id } = await createAgentToken(database.db, "PC de test");
    assert.equal((await processSync(database.db, cooldownDocument(), { tokenId: id, requestId: "test", now: NOW })).status, "success");
  });
  after(() => database.close());

  test("plan du jour, liste de courses au prix du marché, choix de la transmutation", async () => {
    const characters = await listCharacters(database.db);
    const center = await loadProductionCenter(database.db, characters, NOW, null);
    assert.deepEqual(
      center.plans.map((plan) => [plan.characterName.split(" ")[0], plan.actions.map((action) => action.row.groupLabel)]),
      [
        ["Élodie", ["Transmutation"]],
        ["Ægir", ["Tamis à sel"]],
      ],
    );
    const [elodie] = center.plans[0].actions;
    assert.deepEqual(
      elodie.purchases.map((purchase) => [purchase.itemId, purchase.quantity]),
      [
        [12359, 1],
        [12363, 1],
      ],
    );
    assert.equal(center.plans[1].actions[0].unknownRecipe, true);
    assert.deepEqual(
      center.shopping.lines.map((line) => [line.itemId, line.quantity, line.unit, line.source]),
      [
        [12363, 1, 600_000, "hôtel des ventes"],
        [12359, 1, 30_000, "hôtel des ventes"],
      ],
    );
    assert.equal(center.shopping.total, 630_000);
    // Transmutation : l'arcanite l'emporte sur le vrai-argent ; la barre d'or, jamais vue en recharge, reste à part.
    const transmutes = center.recipes.filter((recipe) => recipe.groupLabel === "Transmutation");
    assert.deepEqual(
      transmutes.map((recipe) => [recipe.spellId, recipe.best, recipe.profit]),
      [
        [17187, true, 225_000],
        [11480, false, 32_500],
      ],
    );
    assert.equal(center.recipes.find((recipe) => recipe.spellId === 11479)?.groupKey, null);
  });

  test("statistiques : utilisations, quantités et valeur au prix actuel, cycle mesuré", async () => {
    const next = cooldownDocument();
    next.generatedAt = LATER.toISOString();
    next.accounts[0].craftTracker = {
      ...next.accounts[0].craftTracker!,
      file: { hash: "c".repeat(64), modifiedAt: LATER.toISOString(), size: 900 },
      characters: [{ guid: ZOE, cooldowns: [{ label: "Transmutation", spellId: 11480, expires: unix(LATER) + 22 * HOUR, icon: 136243 }] }],
    };
    const [token] = await database.db.select({ id: t.agentTokens.id }).from(t.agentTokens);
    assert.equal((await processSync(database.db, next, { tokenId: token.id, requestId: "test", now: LATER })).status, "success");

    const characters = await listCharacters(database.db);
    const board = await loadCooldownBoard(database.db, characters, LATER);
    const economy = await loadEconomy(database.db, { now: LATER });
    const period = { from: new Date(LATER.getTime() - 30 * 86_400_000), to: LATER };
    const stats = await loadCooldownStats(database.db, characters, board.groups, economy, period, LATER);
    // Élodie (arcanite), Zoé deux fois (vrai-argent), Ægir (tamis à sel, sans recette connue).
    assert.equal(stats.summary.totals.uses, 4);
    assert.equal(stats.summary.totals.quantity, 3);
    assert.equal(stats.summary.totals.value, 900_000 + 2 * 50_000);
    assert.equal(stats.summary.totals.unpriced, 1);
    const zoe = stats.summary.pairs.find((pair) => pair.uses === 2)!;
    assert.equal(zoe.possible !== null && zoe.utilization !== null, true);
    assert.equal(board.groups.find((group) => group.label === "Transmutation")?.cycleSeconds, unix(LATER) + 22 * HOUR - (unix(FILE_AT) + 23 * HOUR));
    assert.deepEqual(stats.sales, { sales: 0, quantity: 0, net: 0, items: 0 });
    assert.deepEqual(stats.ranks, []);
    assert.equal(stats.summary.days.length, 31);
  });

  test("moteur économique : une recette vue en recharge par Craft Tracker reste à cooldown sans marquage NaowhForever", async () => {
    const later = new Date(LATER.getTime() + HOUR * 1000);
    const next = cooldownDocument();
    next.generatedAt = later.toISOString();
    // Marquages de NaowhForever écartés (ou absents) : Craft Tracker seul dit quelles recettes ont une recharge.
    for (const character of next.accounts[0].recipes!.characters) for (const recipe of character.recipes) recipe.cooldown = false;
    const [token] = await database.db.select({ id: t.agentTokens.id }).from(t.agentTokens);
    assert.equal((await processSync(database.db, next, { tokenId: token.id, requestId: "test", now: later })).status, "success");

    const economy = (await loadEconomy(database.db, { now: later }))!;
    const flag = (spellId: number) => economy.recipes.find((recipe) => recipe.spellId === spellId)?.cooldown;
    // Arcanite et vrai-argent : vus en recharge. Barre d'or : jamais vue, plus marquée.
    assert.deepEqual([flag(17187), flag(11480), flag(11479), flag(2963)], [true, true, false, false]);
  });
});
