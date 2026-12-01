import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import * as t from "@/db/schema";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { listCharacters } from "@/lib/dashboard/queries";
import { processSync } from "@/lib/sync/process";
import type { SyncPayload } from "@/lib/sync/schema";
import { loadCooldownBoard, type CooldownRow } from "./board";
import { stateOf } from "./view";

// Tableau des cooldowns de l'accueil, lu depuis la base après une synchronisation : document de
// tests/fixtures/payloads/economy-account.json complété de recettes à cooldown, de prix sur cinq jours
// et d'un bloc Craft Tracker. Données fictives : aucune ne vient d'une partie réelle.
const BASE: SyncPayload = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../tests/fixtures/payloads/economy-account.json"), "utf8"));
const NOW = new Date("2026-12-01T12:00:00Z");
const FILE_AT = new Date(NOW.getTime() - 30 * 60_000);
const HOUR = 3_600;
const unix = (date: Date) => Math.floor(date.getTime() / 1000);
/** Jour d'Auctionator : jours écoulés depuis le 1er janvier 2020. */
const AUCTION_DAY = Math.floor((NOW.getTime() - Date.UTC(2020, 0, 1)) / 86_400_000);
const ELODIE = "Player-9999-00000001";
const ZOE = "Player-9999-00000005";
const AEGIR = "Player-9999-00000006";
const NOEL = "Player-9999-00000008";

function document(): SyncPayload {
  const payload = structuredClone(BASE);
  payload.agentVersion = "0.13.0";
  payload.generatedAt = NOW.toISOString();
  const account = payload.accounts[0];
  for (const character of account.characters) character.lastSeen = unix(NOW) - 3 * HOUR;
  const market = account.auctionator!.markets[0];
  market.contentHash = "f".repeat(64);
  const price = (key: string, copper: number) => market.items.push({ key, lastMin: copper, days: [0, 1, 2, 3, 4].map((ago) => [AUCTION_DAY - ago, copper, copper, 10]) });
  price("12360", 900_000); // Barre d'arcanite
  price("12359", 30_000); // Barre de thorium
  price("12363", 600_000); // Cristal des arcanes
  price("6037", 50_000); // Barre de vrai-argent
  price("3860", 15_000); // Barre de mithril
  const recipe = (spellId: number, outputItemId: number, reagents: [number, number][]) => ({
    spellId,
    skillLine: 171,
    outputItemId,
    outputQuantity: 1,
    cooldown: true,
    reagents: reagents.map(([itemId, quantity]) => ({ itemId, quantity })),
  });
  const recipes = account.recipes!;
  recipes.file = { ...recipes.file, hash: "e".repeat(64) };
  recipes.characters.find((entry) => entry.guid === ELODIE)!.recipes.push(recipe(17187, 12360, [[12359, 1], [12363, 1]]), recipe(11479, 3577, [[3575, 1]]));
  recipes.characters.push({ guid: ZOE, recipes: [recipe(11480, 6037, [[3860, 1]])] }, { guid: NOEL, recipes: [recipe(11479, 3577, [[3575, 1]])] });
  account.craftTracker = {
    file: { hash: "d".repeat(64), modifiedAt: FILE_AT.toISOString(), size: 900 },
    addonVersion: "2.0.0",
    characters: [
      { guid: ELODIE, cooldowns: [{ label: "Transmutation", spellId: 17187, expires: unix(NOW) - 2 * HOUR, icon: 136243 }] },
      { guid: ZOE, cooldowns: [{ label: "Transmutation", spellId: 11480, expires: unix(FILE_AT) + 23 * HOUR, icon: 136243 }] },
      { guid: AEGIR, cooldowns: [{ label: "Tamis à sel", spellId: 19566, expires: unix(NOW) - 5 * HOUR }] },
    ],
  };
  return payload;
}

let database: TestDatabase;

describe("tableau des cooldowns de l'accueil", () => {
  before(async () => {
    database = await openTestDatabase();
    await database.reset();
    const { id } = await createAgentToken(database.db, "PC de test");
    const result = await processSync(database.db, document(), { tokenId: id, requestId: "test", now: NOW });
    assert.equal(result.status, "success");
  });
  after(() => database.close());

  const load = async (now = NOW) => loadCooldownBoard(database.db, await listCharacters(database.db), now);
  const find = (rows: CooldownRow[], name: string, label: string) => rows.find((row) => row.characterName.startsWith(name) && row.groupLabel === label);

  test("une ligne par personnage et par cooldown partagé, recettes à cooldown jamais vues comprises", async () => {
    const board = await load();
    const keys = board.rows.map((row) => `${row.characterName.split(" ")[0]}:${row.groupLabel}:${row.settled}`).sort();
    // settled : état une fois la recharge finie (Zoé n'aura pas ses composants) ; l'état affiché tient compte de la recharge.
    assert.deepEqual(keys, ["Noël:Objet 3577:unknown", "Zoé:Transmutation:missing", "Ægir:Tamis à sel:ready", "Élodie:Objet 3577:unknown", "Élodie:Transmutation:missing"].sort());
    assert.equal(stateOf(find(board.rows, "Zoé", "Transmutation")!, NOW.getTime(), board.options.soonSeconds), "cooldown");
    assert.equal(board.trackedAccounts, 1);
    assert.equal(board.trackerSeenAt, FILE_AT.toISOString());
  });

  test("bénéfice au prix du marché, composants comptés sur le personnage", async () => {
    const { rows } = await load();
    const elodie = find(rows, "Élodie", "Transmutation")!;
    assert.equal(elodie.spellId, 17187);
    assert.equal(elodie.skillLine, 171);
    assert.equal(elodie.costCopper, 630_000);
    assert.equal(elodie.saleCopper, 855_000); // commission de 5 % déduite
    assert.equal(elodie.profitCopper, 225_000);
    assert.deepEqual(
      elodie.reagents.map((line) => [line.itemId, line.need, line.have]),
      [
        [12359, 1, 0],
        [12363, 1, 0],
      ],
    );
    // Durée apprise sur la recharge de Zoé : un minimum (23 h), jamais la base du bénéfice par jour.
    assert.equal(elodie.durationSeconds, 23 * HOUR);
    assert.equal(elodie.cycleSeconds, null);
    assert.equal(elodie.profitPerDayCopper, null);
  });

  test("sans recette connue ni prix, les colonnes de valeur restent vides", async () => {
    const { rows } = await load();
    const salt = find(rows, "Ægir", "Tamis à sel")!;
    assert.equal(salt.spellId, 19566);
    assert.equal(salt.profitCopper, null);
    assert.equal(salt.costCopper, null);
    assert.deepEqual(salt.reagents, []);
    assert.equal(salt.durationSeconds, null);
  });

  test("sans cycle mesuré, ni bénéfice par jour ni projection", async () => {
    const board = await load();
    assert.equal(board.profit7, null);
    assert.equal(board.profit30, null);
  });

  test("données de plus de 7 jours : obsolètes, jamais « disponible »", async () => {
    const { rows } = await load(new Date(NOW.getTime() + 8 * 86_400_000));
    assert.equal(find(rows, "Ægir", "Tamis à sel")!.settled, "stale");
    assert.equal(find(rows, "Zoé", "Transmutation")!.settled, "stale");
  });

  test("deux utilisations d'un même personnage : cycle mesuré, bénéfice par jour et projections", async () => {
    // Un jour plus tard, Zoé a relancé sa transmutation : nouveau fichier, nouvelle fin de recharge.
    const later = new Date(NOW.getTime() + 24 * HOUR * 1000);
    const next = document();
    next.generatedAt = later.toISOString();
    next.accounts[0].craftTracker = {
      ...next.accounts[0].craftTracker!,
      file: { hash: "c".repeat(64), modifiedAt: later.toISOString(), size: 900 },
      characters: [{ guid: ZOE, cooldowns: [{ label: "Transmutation", spellId: 11480, expires: unix(later) + 22 * HOUR, icon: 136243 }] }],
    };
    const [token] = await database.db.select({ id: t.agentTokens.id }).from(t.agentTokens);
    assert.equal((await processSync(database.db, next, { tokenId: token.id, requestId: "test", now: later })).status, "success");

    const board = await load(later);
    const zoe = find(board.rows, "Zoé", "Transmutation")!;
    const cycle = unix(later) + 22 * HOUR - (unix(FILE_AT) + 23 * HOUR);
    assert.equal(zoe.cycleSeconds, cycle);
    assert.equal(zoe.profitCopper, 32_500); // 47 500 net de la barre de vrai-argent − 15 000 de mithril
    assert.equal(zoe.profitPerDayCopper, Math.round((32_500 * 86_400) / cycle));
    // Le cycle vaut pour le cooldown partagé, donc aussi pour Élodie.
    assert.equal(find(board.rows, "Élodie", "Transmutation")!.cycleSeconds, cycle);
    assert.ok(board.profit7 !== null && board.profit7 > 0);
    assert.ok(board.profit30 !== null && board.profit30 > board.profit7);
  });

  test("personnage masqué ou absent de la liste : aucune ligne", async () => {
    const characters = (await listCharacters(database.db)).filter((character) => !character.name.startsWith("Élodie"));
    const board = await loadCooldownBoard(database.db, characters, NOW);
    assert.equal(board.rows.filter((row) => row.characterName.startsWith("Élodie")).length, 0);
  });
});
