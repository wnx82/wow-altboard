import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { MAX_QUANTITY, MAX_SHOPPING_ITEMS } from "./limits";
import { addShopping, clearShopping, listShopping, mergeLines, removeShopping, setShoppingChecked, setShoppingQuantity } from "./store";

// Liste d'achats : objets fictifs (identifiants inventés).
const NOW = new Date("2026-12-06T10:00:00Z");
const LATER = new Date("2026-12-06T11:00:00Z");

let database: TestDatabase;

before(async () => {
  database = await openTestDatabase();
});

after(async () => {
  await database.close();
});

beforeEach(async () => {
  await database.reset();
});

describe("liste d'achats", () => {
  test("lignes : une par objet, quantités additionnées et plafonnées, lignes invalides ignorées", () => {
    assert.deepEqual(
      mergeLines([
        { itemId: 10, quantity: 2 },
        { itemId: 11, quantity: 1 },
        { itemId: 10, quantity: 3 },
        { itemId: 0, quantity: 1 },
        { itemId: 12, quantity: 0 },
        { itemId: 13, quantity: 1.5 },
        { itemId: 14, quantity: MAX_QUANTITY + 5 },
      ]),
      [
        { itemId: 10, quantity: 5 },
        { itemId: 11, quantity: 1 },
        { itemId: 14, quantity: MAX_QUANTITY },
      ],
    );
  });

  test("ajout : objet nouveau listé, objet déjà listé augmenté et remis à acheter", async () => {
    const db = database.db;
    assert.deepEqual(await addShopping(db, [{ itemId: 10, quantity: 2 }, { itemId: 11, quantity: 1 }], "Commissions", NOW), { ok: true, added: 2, updated: 0 });
    const [first] = await listShopping(db);
    assert.equal(await setShoppingChecked(db, first.id, true, NOW), true);
    assert.deepEqual(await addShopping(db, [{ itemId: 10, quantity: 3 }, { itemId: 12, quantity: 4 }], null, LATER), { ok: true, added: 1, updated: 1 });
    const items = await listShopping(db);
    assert.deepEqual(
      items.map((item) => [item.itemId, item.quantity, item.source, item.checkedAt]),
      [
        [10, 5, "Commissions", null],
        [11, 1, "Commissions", null],
        [12, 4, null, null],
      ],
    );
    assert.equal((await addShopping(db, [], null, NOW)).ok, false);
  });

  test("ordre : à acheter d'abord dans l'ordre d'ajout, achetés ensuite", async () => {
    const db = database.db;
    await addShopping(db, [{ itemId: 10, quantity: 1 }], null, NOW);
    await addShopping(db, [{ itemId: 11, quantity: 1 }], null, LATER);
    const [first] = await listShopping(db);
    await setShoppingChecked(db, first.id, true, LATER);
    assert.deepEqual((await listShopping(db)).map((item) => item.itemId), [11, 10]);
  });

  test("quantité, retrait et vidage", async () => {
    const db = database.db;
    await addShopping(db, [{ itemId: 10, quantity: 1 }, { itemId: 11, quantity: 1 }, { itemId: 12, quantity: 1 }], null, NOW);
    const [a, b, c] = await listShopping(db);
    assert.deepEqual(await setShoppingQuantity(db, a.id, 7, LATER), { ok: true });
    assert.equal((await setShoppingQuantity(db, a.id, 0, LATER)).ok, false);
    assert.equal((await setShoppingQuantity(db, a.id, MAX_QUANTITY + 1, LATER)).ok, false);
    assert.equal((await setShoppingQuantity(db, 999_999, 3, LATER)).ok, false);
    assert.equal((await listShopping(db))[0].quantity, 7);

    assert.equal(await removeShopping(db, b.id), true);
    assert.equal(await removeShopping(db, b.id), false);
    await setShoppingChecked(db, c.id, true, LATER);
    assert.equal(await clearShopping(db, "checked"), 1);
    assert.deepEqual((await listShopping(db)).map((item) => item.itemId), [10]);
    assert.equal(await clearShopping(db, "all"), 1);
    assert.equal((await listShopping(db)).length, 0);
  });

  test("plafond : une liste pleine refuse un objet nouveau, pas un objet déjà listé", async () => {
    const db = database.db;
    const full = Array.from({ length: MAX_SHOPPING_ITEMS }, (_, index) => ({ itemId: index + 1, quantity: 1 }));
    assert.equal((await addShopping(db, full, null, NOW)).ok, true);
    assert.equal((await addShopping(db, [{ itemId: MAX_SHOPPING_ITEMS + 1, quantity: 1 }], null, NOW)).ok, false);
    assert.deepEqual(await addShopping(db, [{ itemId: 1, quantity: 2 }], null, NOW), { ok: true, added: 0, updated: 1 });
  });
});
