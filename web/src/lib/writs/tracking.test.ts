import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { asc } from "drizzle-orm";
import * as t from "@/db/schema";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { DEFAULT_RESET } from "@/lib/checklists/period";
import { createItem, deleteItem, listChecklist, MAX_ITEMS, MAX_LABEL_LENGTH, setCheck } from "@/lib/checklists/store";
import { processSync } from "@/lib/sync/process";
import type { SyncPayload } from "@/lib/sync/schema";
import { loadWritTracking, trackWrits, untrackAllWrits, writTaskLabel } from "./tracking";

const BASE: SyncPayload = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../tests/fixtures/payloads/two-accounts.json"), "utf8"),
);
// Dimanche 6 décembre 2026, 11 h de Bruxelles ; le lendemain à la même heure, la journée a recommencé.
const NOW = new Date("2026-12-06T10:00:00Z");
const TOMORROW = new Date("2026-12-07T10:00:00Z");

let database: TestDatabase;
let ids: number[];

before(async () => {
  database = await openTestDatabase();
});

after(async () => {
  await database.close();
});

beforeEach(async () => {
  await database.reset();
  const { id } = await createAgentToken(database.db, "PC de test");
  await processSync(database.db, BASE, { tokenId: id, requestId: "test", now: new Date("2026-10-04T14:00:00Z") });
  ids = (await database.db.select({ id: t.characters.id }).from(t.characters).orderBy(asc(t.characters.id))).map((row) => row.id);
});

describe("suivi du jour des commissions", () => {
  test("intitulé : objet et zone, raccourci sans dépasser la longueur des listes", () => {
    assert.equal(writTaskLabel("Masque en tisse-ombre", "Désolace"), "Commission : Masque en tisse-ombre · Désolace");
    assert.equal(writTaskLabel("Potion", null), "Commission : Potion");
    const long = writTaskLabel("x".repeat(60), "Désolace");
    assert.equal(long, `Commission : ${"x".repeat(60)}`);
    const huge = writTaskLabel("y".repeat(200), "Désolace");
    assert.equal([...huge].length, MAX_LABEL_LENGTH);
    assert.ok(huge.endsWith("…"));
  });

  test("suivre : une tâche journalière par commission, personnages ajoutés sans doublon, coche du jour", async () => {
    const db = database.db;
    const [first, second] = ids;
    const writs = [
      { writId: 264105, label: "Commission : Potion · Tanaris" },
      { writId: 264106, label: "Commission : Bombe · Désolace" },
    ];
    assert.deepEqual(await trackWrits(db, writs, [first], NOW), { ok: true, created: 2, extended: 0 });
    assert.deepEqual(await trackWrits(db, [writs[0]], [first, second], NOW), { ok: true, created: 0, extended: 1 });

    let tracking = await loadWritTracking(db, NOW, DEFAULT_RESET);
    assert.deepEqual([...tracking.keys()].sort(), [264105, 264106]);
    const potion = tracking.get(264105)!;
    assert.deepEqual(potion.members.map((member) => member.characterId).sort((a, b) => a - b), [first, second].sort((a, b) => a - b));

    // La tâche est une tâche des listes : elle se coche pour la journée en cours, puis repart à zéro.
    assert.equal(await setCheck(db, potion.itemId, first, true, NOW, DEFAULT_RESET), true);
    tracking = await loadWritTracking(db, NOW, DEFAULT_RESET);
    assert.equal(tracking.get(264105)!.members.find((member) => member.characterId === first)!.done, true);
    assert.equal(tracking.get(264105)!.members.find((member) => member.characterId === second)!.done, false);
    assert.equal((await loadWritTracking(db, TOMORROW, DEFAULT_RESET)).get(264105)!.members.every((member) => !member.done), true);

    const items = await listChecklist(db, NOW, DEFAULT_RESET);
    assert.deepEqual(items.map((item) => [item.label, item.period]), [
      ["Commission : Potion · Tanaris", "daily"],
      ["Commission : Bombe · Désolace", "daily"],
    ]);
  });

  test("refus : aucun personnage connu, aucune commission, listes pleines", async () => {
    const db = database.db;
    const writ = { writId: 264105, label: "Commission : Potion" };
    assert.equal((await trackWrits(db, [writ], [], NOW)).ok, false);
    assert.equal((await trackWrits(db, [writ], [999_999], NOW)).ok, false);
    assert.equal((await trackWrits(db, [], [ids[0]], NOW)).ok, false);
    for (let index = 0; index < MAX_ITEMS; index += 1) {
      assert.equal((await createItem(db, { label: `Tâche ${index}`, period: "daily", characterIds: [ids[0]] }, NOW)).ok, true);
    }
    assert.equal((await trackWrits(db, [writ], [ids[0]], NOW)).ok, false);
  });

  test("retirer : les tâches des commissions seulement ; une tâche supprimée dans Listes n'est plus suivie", async () => {
    const db = database.db;
    await createItem(db, { label: "Farm", period: "daily", characterIds: [ids[0]] }, NOW);
    await trackWrits(db, [{ writId: 264105, label: "A" }, { writId: 264106, label: "B" }], [ids[0]], NOW);
    const tracking = await loadWritTracking(db, NOW, DEFAULT_RESET);
    assert.equal(await deleteItem(db, tracking.get(264105)!.itemId), true);
    assert.deepEqual([...(await loadWritTracking(db, NOW, DEFAULT_RESET)).keys()], [264106]);
    assert.equal(await untrackAllWrits(db), 1);
    assert.deepEqual((await listChecklist(db, NOW, DEFAULT_RESET)).map((item) => item.label), ["Farm"]);
  });
});
