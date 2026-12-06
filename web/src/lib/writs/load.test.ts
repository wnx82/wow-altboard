import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { eq } from "drizzle-orm";
import * as t from "@/db/schema";
import { openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import { listNaowhHouses, loadNaowhPrices, naowhHouseLabel } from "@/lib/economy/naowh";
import { processSync } from "@/lib/sync/process";
import type { SyncPayload } from "@/lib/sync/schema";
import { loadWritsPage } from "./load";

// Prix de la page Commissions lus dans NaowhForever : document de l'agent 0.12.0 des fixtures (maisons
// « Royaume Fictif-Alliance » et « 6947-Blackwater »), plus des prix posés à la main sur une commission.

const BASE: SyncPayload = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../tests/fixtures/payloads/naowh-account.json"), "utf8"));
const NOW = new Date("2026-11-28T12:00:00Z");
const SHADOWEAVE_GLOVES_WRIT = 264105;
const SHADOWEAVE_GLOVES = 10023;

let database: TestDatabase;

before(async () => {
  database = await openTestDatabase();
});

after(async () => {
  await database.close();
});

beforeEach(async () => {
  await database.reset();
  const { id: tokenId } = await createAgentToken(database.db, "PC de test");
  await processSync(database.db, structuredClone(BASE), { tokenId, requestId: "test", now: NOW });
});

describe("prix NaowhForever des commissions", () => {
  test("maisons de WoW Forever, la plus récemment scannée d'abord ; prix d'une maison", async () => {
    const houses = await listNaowhHouses(database.db, "_forever_");
    assert.deepEqual(houses.map((house) => house.houseKey).sort(), ["6947-Blackwater", "Royaume Fictif-Alliance"]);
    assert.ok((houses[0].scannedAt?.getTime() ?? -1) >= (houses[1].scannedAt?.getTime() ?? -1));
    assert.deepEqual(await listNaowhHouses(database.db, "_classic_"), []);

    const fictif = houses.find((house) => house.houseKey === "Royaume Fictif-Alliance")!;
    assert.ok(fictif.items > 0);
    assert.equal(naowhHouseLabel(fictif), "Royaume Fictif · Alliance");
    const prices = await loadNaowhPrices(database.db, fictif.id);
    const quote = prices.get(101)!;
    assert.deepEqual([quote.low, quote.median, quote.listed], [101_000, 111_100, 4]);
    // Dernier jour de l'historique : le plus récent des jours reçus.
    assert.ok(quote.market && quote.market.day >= "2026-11-27", JSON.stringify(quote.market));
    assert.equal(prices.get(127)?.market, null);
  });

  test("la commission et son objet prennent « The Market » de la maison choisie", async () => {
    const houses = await listNaowhHouses(database.db, "_forever_");
    const fictif = houses.find((house) => house.houseKey === "Royaume Fictif-Alliance")!;
    const scan = new Date("2026-12-01T09:00:00Z");
    const seen = new Date("2026-12-06T18:00:00Z");
    await database.db.insert(t.naowhPrices).values([
      { houseId: fictif.id, itemId: SHADOWEAVE_GLOVES_WRIT, lowCopper: 16_000, medianCopper: 8_100, listed: 24, pricedAt: seen, medianAt: scan },
      { houseId: fictif.id, itemId: SHADOWEAVE_GLOVES, lowCopper: 21_000, medianCopper: null, listed: 2, pricedAt: seen, medianAt: null },
    ]);
    await database.db.insert(t.naowhPriceDays).values([
      { houseId: fictif.id, itemId: SHADOWEAVE_GLOVES_WRIT, day: "2026-12-05", medianCopper: 12_000, listed: 9 },
      { houseId: fictif.id, itemId: SHADOWEAVE_GLOVES_WRIT, day: "2026-12-06", medianCopper: 17_500, listed: 5 },
    ]);

    const page = await loadWritsPage(database.db, NOW, { houseId: fictif.id });
    assert.equal(page.house?.id, fictif.id);
    assert.equal(page.houses.length, 2);
    const row = page.rows.find((candidate) => candidate.writ.id === SHADOWEAVE_GLOVES_WRIT)!;
    // La médiane du scan du 1er décembre (81 pa) cède la place au dernier jour de l'historique.
    assert.deepEqual(row.writPrice, { copper: 17_500, basis: "naowh", day: "2026-12-06", available: 5, low: 16_000 });
    assert.deepEqual(row.itemPrice, { copper: 21_000, basis: "naowh plus bas", day: "2026-12-06", available: 2 });
    assert.equal(row.cost, 38_500);

    // Maison inconnue : la plus récemment scannée.
    const fallback = await loadWritsPage(database.db, NOW, { houseId: 999_999 });
    assert.equal(fallback.house?.id, houses[0].id);
  });

  test("sans NaowhForever : aucune maison, les commissions restent listées", async () => {
    await database.db.delete(t.naowhHouses).where(eq(t.naowhHouses.flavor, "_forever_"));
    const page = await loadWritsPage(database.db, NOW);
    assert.equal(page.house, null);
    assert.equal(page.rows.length, 150);
    assert.equal(page.rows.find((row) => row.writ.id === SHADOWEAVE_GLOVES_WRIT)!.writPrice, null);
  });
});
