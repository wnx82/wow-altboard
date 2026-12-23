import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { listCharacters } from "@/lib/dashboard/queries";
import { processSync } from "@/lib/sync/process";
import { loadCooldownBoard, type CooldownRow } from "./board";
import { stateOf } from "./view";

import { cooldownDocument as document, FILE_AT, HOUR, NOW, unix, ZOE } from "./test-document";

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
    // Objet 3577 : Craft Tracker ne connaît pas Noël ; la transmutation relevée d'Élodie peut partager sa recharge.
    // settled : état une fois la recharge finie (Zoé n'aura pas ses composants) ; l'état affiché tient compte de la recharge.
    assert.deepEqual(keys, ["Noël:Objet 3577:unknown", "Zoé:Transmutation:missing", "Ægir:Tamis à sel:ready", "Élodie:Objet 3577:unknown", "Élodie:Transmutation:missing"].sort());
    assert.equal(stateOf(find(board.rows, "Zoé", "Transmutation")!, NOW.getTime(), board.options.soonSeconds), "cooldown");
    assert.equal(board.trackedAccounts, 1);
    assert.equal(board.trackerSeenAt, FILE_AT.toISOString());
  });

  test("suivi par Craft Tracker sans aucune recharge du métier : probablement disponible, jamais annoncé comme prêt", async () => {
    const noel = (await listCharacters(database.db)).find((character) => character.name.startsWith("Noël"))!;
    await database.db.update(t.characters).set({ craftTrackerAt: FILE_AT }).where(eq(t.characters.id, noel.id));
    try {
      const row = find((await load()).rows, "Noël", "Objet 3577")!;
      assert.deepEqual([row.settled, row.expiresAt], ["likely", null]);
      assert.equal(find((await load()).rows, "Élodie", "Objet 3577")!.settled, "unknown");
      // Fichier de plus de sept jours : on ne sait plus.
      assert.equal(find((await load(new Date(NOW.getTime() + 8 * 24 * HOUR * 1000))).rows, "Noël", "Objet 3577")!.settled, "unknown");
    } finally {
      await database.db.update(t.characters).set({ craftTrackerAt: null }).where(eq(t.characters.id, noel.id));
    }
  });

  test("bénéfice au prix du marché, composants comptés sur le personnage", async () => {
    const { rows } = await load();
    const elodie = find(rows, "Élodie", "Transmutation")!;
    assert.equal(elodie.spellId, 17187);
    // Sorts du personnage pour ce cooldown : relevé et recettes connues ; ceux des autres n'y sont pas.
    assert.deepEqual(elodie.spells, [17187]);
    assert.deepEqual(find(rows, "Zoé", "Transmutation")!.spells, [11480]);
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
    // Objet (tamis à sel, Craft Tracker 2.1.0) : aucun sort.
    assert.equal(salt.spellId, null);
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
