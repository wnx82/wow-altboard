import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { asc, eq } from "drizzle-orm";
import * as t from "@/db/schema";
import { countRows, openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { deleteAccount } from "@/lib/dashboard/delete-account";
import { processSync } from "@/lib/sync/process";
import type { SyncPayload } from "@/lib/sync/schema";
import { MAX_SLOTS_PER_ACCOUNT } from "./limits";
import {
  addCharacterToPlan,
  addSlot,
  importPlan,
  linkSlot,
  linkSuggestions,
  listRosterAccounts,
  listRosterHeritage,
  listRosterSlots,
  removeSlot,
  setHeritageChecked,
  setHeritageSlot,
  updateSlot,
} from "./store";

// Deux comptes : 11…#1 (mage couture/enchantement, chaman dépeçage, prêtre alchimie/herboristerie,
// paladin sans métier) et 22…#1 (chasseur travail du cuir/dépeçage, démoniste herboristerie/couture).
const BASE: SyncPayload = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../tests/fixtures/payloads/two-accounts.json"), "utf8"),
);
const NOW = new Date("2026-12-08T10:00:00Z");

let database: TestDatabase;
let first: number;
let second: number;
let byName: Map<string, number>;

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
  [first, second] = (await database.db.select({ id: t.wowAccounts.id }).from(t.wowAccounts).orderBy(asc(t.wowAccounts.id))).map((row) => row.id);
  byName = new Map((await database.db.select({ id: t.characters.id, name: t.characters.name }).from(t.characters)).map((row) => [row.name, row.id]));
});

const MAGE_PLAN = { classToken: "MAGE", professions: [197, 333] };

describe("plan des personnages en base", () => {
  test("import à la suite, puis en remplacement ; validation des classes et métiers", async () => {
    const plan = [
      { accountId: first, slots: [MAGE_PLAN, { classToken: "DRUID", professions: [171, 182] }] },
      { accountId: second, slots: [{ classToken: "HUNTER", professions: [165, 393] }] },
    ];
    assert.deepEqual(await importPlan(database.db, plan, false, NOW), { ok: true, added: 3, removed: 0 });
    assert.deepEqual(await importPlan(database.db, [{ accountId: first, slots: [{ classToken: "ROGUE", professions: [] }] }], false, NOW), { ok: true, added: 1, removed: 0 });
    let slots = await listRosterSlots(database.db);
    assert.deepEqual(
      slots.filter((slot) => slot.accountId === first).map((slot) => [slot.position, slot.classToken, slot.professions]),
      [
        [0, "MAGE", [197, 333]],
        [1, "DRUID", [171, 182]],
        [2, "ROGUE", []],
      ],
    );

    assert.deepEqual(await importPlan(database.db, [{ accountId: first, slots: [{ classToken: "PRIEST", professions: [171] }] }], true, NOW), { ok: true, added: 1, removed: 3 });
    slots = await listRosterSlots(database.db);
    assert.deepEqual(
      slots.map((slot) => [slot.accountId, slot.classToken]),
      [
        [first, "PRIEST"],
        [second, "HUNTER"],
      ],
    );

    assert.deepEqual(await importPlan(database.db, [{ accountId: first, slots: [{ classToken: "BARDE", professions: [] }] }], false, NOW), { ok: false, error: "Classe inconnue." });
    assert.deepEqual(await addSlot(database.db, first, { classToken: "MAGE", professions: [185] }, NOW), { ok: false, error: "Métier inconnu." });
    assert.deepEqual(await addSlot(database.db, first, { classToken: "MAGE", professions: [197, 197] }, NOW), { ok: false, error: "Deux fois le même métier." });
    assert.deepEqual(await addSlot(database.db, 999_999, MAGE_PLAN, NOW), { ok: false, error: "Compte inconnu." });
    const full = Array.from({ length: MAX_SLOTS_PER_ACCOUNT }, () => MAGE_PLAN);
    assert.equal((await importPlan(database.db, [{ accountId: second, slots: full }], false, NOW)).ok, false);
    assert.deepEqual(await listRosterAccounts(database.db).then((accounts) => accounts.map((account) => account.id)), [first, second]);
  });

  test("lien : même compte, même classe ; changer de classe délie ; supprimer le personnage rend l'emplacement à créer", async () => {
    const added = await addSlot(database.db, first, MAGE_PLAN, NOW);
    assert.ok(added.ok);
    const mage = byName.get("Élodie Brisefer")!;
    assert.deepEqual(await linkSlot(database.db, added.id, byName.get("Märta Ünsal")!, NOW), { ok: false, error: "Ce personnage n'est pas sur ce compte." });
    assert.deepEqual(await linkSlot(database.db, added.id, byName.get("Zoé D'Ambre")!, NOW), { ok: false, error: "Ce personnage n'est pas de la classe prévue." });
    assert.deepEqual(await linkSlot(database.db, added.id, mage, NOW), { ok: true, name: "Élodie Brisefer" });

    // Lié ailleurs, le personnage change d'emplacement.
    const other = await addSlot(database.db, first, { classToken: "MAGE", professions: [] }, NOW);
    assert.ok(other.ok);
    await linkSlot(database.db, other.id, mage, NOW);
    let slots = await listRosterSlots(database.db);
    assert.deepEqual(
      slots.map((slot) => slot.characterId),
      [null, mage],
    );

    assert.deepEqual(await updateSlot(database.db, other.id, { classToken: "MAGE", professions: [171] }, NOW), { ok: true, unlinked: false });
    assert.deepEqual(await updateSlot(database.db, other.id, { classToken: "PRIEST", professions: [171] }, NOW), { ok: true, unlinked: true });
    await linkSlot(database.db, added.id, mage, NOW);
    await database.db.delete(t.characters).where(eq(t.characters.id, mage));
    slots = await listRosterSlots(database.db);
    assert.deepEqual(
      slots.map((slot) => [slot.classToken, slot.characterId]),
      [
        ["MAGE", null],
        ["PRIEST", null],
      ],
    );
    assert.equal(await removeSlot(database.db, added.id), true);
    assert.equal(await removeSlot(database.db, added.id), false);
  });

  test("liens proposés posés d'un coup ; personnage hors plan ajouté avec ses métiers", async () => {
    await importPlan(
      database.db,
      [{ accountId: first, slots: [{ classToken: "PRIEST", professions: [171, 182] }, MAGE_PLAN, { classToken: "WARLOCK", professions: [197] }] }],
      false,
      NOW,
    );
    assert.equal(await linkSuggestions(database.db, first, NOW), 2);
    assert.deepEqual(
      (await listRosterSlots(database.db)).map((slot) => slot.characterId),
      [byName.get("Ægir Çélèste"), byName.get("Élodie Brisefer"), null],
    );
    assert.equal(await linkSuggestions(database.db, first, NOW), 0);

    const shaman = byName.get("Zoé D'Ambre")!;
    assert.deepEqual(await addCharacterToPlan(database.db, shaman, NOW), { ok: true, name: "Zoé D'Ambre" });
    assert.deepEqual(await addCharacterToPlan(database.db, shaman, NOW), { ok: false, error: "Ce personnage est déjà dans le plan." });
    const added = (await listRosterSlots(database.db)).at(-1)!;
    // Dépeçage seulement : la cuisine n'est pas un métier principal.
    assert.deepEqual([added.classToken, added.professions, added.characterId, added.position], ["SHAMAN", [393], shaman, 3]);
  });

  test("héritage : désignation validée, coche manuelle ; supprimer le compte efface le plan", async () => {
    await importPlan(database.db, [{ accountId: first, slots: [MAGE_PLAN, { classToken: "PRIEST", professions: [171] }] }], false, NOW);
    const [mage, priest] = await listRosterSlots(database.db);
    assert.deepEqual(await setHeritageSlot(database.db, first, 333, mage.id, NOW), { ok: true });
    assert.deepEqual(await setHeritageSlot(database.db, first, 333, priest.id, NOW), { ok: false, error: "Cet emplacement ne prévoit pas ce métier." });
    assert.deepEqual(await setHeritageSlot(database.db, second, 333, mage.id, NOW), { ok: false, error: "Emplacement introuvable sur ce compte." });
    assert.deepEqual(await setHeritageSlot(database.db, first, 182, null, NOW), { ok: false, error: "Métier sans point d'héritage." });
    assert.deepEqual(await setHeritageChecked(database.db, first, 333, true, NOW), { ok: true });
    assert.deepEqual(await listRosterHeritage(database.db), [{ accountId: first, skillLine: 333, slotId: mage.id, checkedAt: NOW }]);
    await setHeritageChecked(database.db, first, 333, false, NOW);
    assert.equal((await listRosterHeritage(database.db))[0].checkedAt, null);

    // Retirer l'emplacement désigné revient au choix par défaut.
    await removeSlot(database.db, mage.id);
    assert.equal((await listRosterHeritage(database.db))[0].slotId, null);

    await deleteAccount(database.db, first);
    assert.equal(await countRows(database.db, t.rosterSlots), 0);
    assert.equal(await countRows(database.db, t.rosterHeritage), 0);
  });
});
