import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import * as t from "@/db/schema";
import { countRows, openTestDatabase, type TestDatabase } from "@/db/testing";
import { createAgentToken } from "@/lib/agent-tokens";
import type { Fetch } from "@/lib/economy/item-names";
import { loadGearPlanner } from "@/lib/dashboard/gear-planner-data";
import { processSync } from "@/lib/sync/process";
import type { SyncPayload } from "@/lib/sync/schema";
import { tooltipUrl } from "../item-tooltips";
import { loadEnchantPrices } from "./enchant-prices";
import { loadCharacterBis } from "./load";
import { planOwned } from "./owned";
import { readOwnedTooltips } from "./owned-load";
import { planBis } from "./plan";
import { pickList, planList } from "./list-plan";
import { findSpec, guideUrl, listDataUrl, listKey, ONYXIA_LOOT_KEY } from "./specs";
import { clearBisChoices, ensureGuides, ensureLists, FRESH_MS, loadBisChoices, loadCharacterSpec, loadGuides, REFRESH_PAUSE_MS, refreshGuide, saveBisChoice, saveCharacterSpec } from "./store";
import { weightsOf } from "./weights";

// Élodie Brisefer : mage de niveau 25 (Alliance) qui porte le Mantelet rose (5274) ; Bjørn Ångström,
// démoniste de l'autre compte, garde l'objet 1191 dans ses sacs.
const BASE: SyncPayload = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../../tests/fixtures/payloads/two-accounts.json"), "utf8"));
const NOW = new Date("2026-12-10T12:00:00Z");

const page = (markup: string, items: Record<number, object> = {}) =>
  `<html><head><title>Fire Mage DPS Best in Slot (BiS) Gear - WoW: Forever - Wowhead</title></head><body><script>WH.Gatherer.addData(3, 16, ${JSON.stringify(items)});</script><script>WH.markup.printHtml(${JSON.stringify(markup)}, "guide-body");</script></body></html>`;

const FIRE = page(
  [
    '[h3 toc="Head"]Tête[/h3][table]',
    "[tr][td]BiS[/td][td][item=99001][/td][td]Quest[/td][/tr]",
    "[tr][td]Good[/td][td][item=1191][/td][td]World drop[/td][/tr][/table]",
    '[h3 toc="Shoulders"]Épaules[/h3][table][tr][td]BiS[/td][td][item=5274][/td][td]Vendor[/td][/tr][/table]',
  ].join("\n"),
  { 99001: { name_enus: "Hat of the Guide", quality: 4, icon: "inv_helmet_01", jsonequip: { slotbak: 1 } } },
);
const ONYXIA = page('[h2 toc="Loot"]Loot[/h2][tabs][tab name="T2"][table][tr][td][item=16914][/td][/tr][tr][td][item=16963][/td][/tr][/table][/tab][/tabs]');

const FIRE_MAGE = findSpec("mage/fire")!;
/** Listes de wowtbc.gg : au palier 1, un objet de Hyjal puis l'objet que garde le démoniste. */
const LISTS = JSON.stringify({
  result: {
    pageContext: {
      bisList: {
        "pre-raid": { gear: { head: [{ id: 1191 }] }, enchants: {} },
        t1: { gear: { head: [{ id: 99002 }, { id: 1191, delta: -2 }], shoulder: [{ id: 5274 }] }, enchants: {} },
      },
      gearData: [
        { id: 99002, name: "Hat of the List", ilvl: 76, rarity: "epic", icon: "inv_helmet_02", source: "Kathris the Haunted", source_type: "Hyjal Summit" },
        { id: 1191, name: "Bag Hat", source: "World drop" },
        { id: 5274, name: "Rose Mantle", source: "Tailoring", source_type: "Crafted" },
      ],
      enchantsData: [],
    },
  },
});

/** Faux Wowhead : une page par adresse, et le compte des appels. */
function fakeWowhead(pages: Record<string, string | number>) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl: Fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    const body = pages[url];
    if (typeof body === "number") return new Response("", { status: body, headers: body >= 300 && body < 400 ? { location: "https://www.wowhead.com/guide" } : {} });
    if (body === undefined) return new Response("", { status: 404 });
    return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
  };
  return { fetchImpl, calls };
}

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

describe("guides de Wowhead en base", () => {
  test("lu, gardé, puis relu seulement quand il date ou sur demande", async () => {
    const { db } = database;
    const { fetchImpl, calls } = fakeWowhead({ [guideUrl("mage/fire")]: FIRE, [guideUrl(ONYXIA_LOOT_KEY)]: ONYXIA });

    assert.deepEqual(await ensureGuides(db, "mage/fire", { now: NOW, fetch: fetchImpl }), { ok: true });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].init?.redirect, "manual");
    assert.equal((calls[0].init?.headers as Record<string, string>)["user-agent"], "wow-altboard");
    const stored = await loadGuides(db, ["mage/fire", ONYXIA_LOOT_KEY]);
    assert.equal(stored.get("mage/fire")?.title, "Fire Mage DPS Best in Slot (BiS) Gear - WoW: Forever");
    assert.deepEqual((stored.get(ONYXIA_LOOT_KEY)?.data as { itemIds: number[] }).itemIds, [16914, 16963]);

    // Récent : rien n'est relu, même sur demande avant la pause.
    await ensureGuides(db, "mage/fire", { now: new Date(NOW.getTime() + 60_000), fetch: fetchImpl });
    await ensureGuides(db, "mage/fire", { now: new Date(NOW.getTime() + 60_000), fetch: fetchImpl, force: true });
    assert.equal(calls.length, 2);
    // Sur demande après la pause, ou au-delà d'un jour : relu.
    await ensureGuides(db, "mage/fire", { now: new Date(NOW.getTime() + REFRESH_PAUSE_MS), fetch: fetchImpl, force: true });
    assert.equal(calls.length, 4);
    await ensureGuides(db, "mage/fire", { now: new Date(NOW.getTime() + REFRESH_PAUSE_MS + FRESH_MS), fetch: fetchImpl });
    assert.equal(calls.length, 6);
  });

  test("Wowhead en échec : l'ancien guide reste ; guide absent, illisible ou inconnu : une erreur", async () => {
    const { db } = database;
    const good = fakeWowhead({ [guideUrl("mage/fire")]: FIRE, [guideUrl(ONYXIA_LOOT_KEY)]: ONYXIA });
    await ensureGuides(db, "mage/fire", { now: NOW, fetch: good.fetchImpl });

    const down = fakeWowhead({ [guideUrl("mage/fire")]: 503, [guideUrl(ONYXIA_LOOT_KEY)]: 503 });
    const later = new Date(NOW.getTime() + FRESH_MS);
    const result = await ensureGuides(db, "mage/fire", { now: later, fetch: down.fetchImpl });
    assert.deepEqual(result, { ok: false, error: "Wowhead a répondu 503. Le guide lu précédemment reste affiché." });
    assert.equal((await loadGuides(db, ["mage/fire"])).get("mage/fire")?.fetchedAt.getTime(), NOW.getTime());

    const moved = fakeWowhead({ [guideUrl("druid/balance")]: 301 });
    assert.deepEqual(await refreshGuide(db, "druid/balance", { now: NOW, fetch: moved.fetchImpl }), { ok: false, error: "Wowhead n'a pas ce guide pour WoW Forever." });
    const empty = fakeWowhead({ [guideUrl("druid/balance")]: page("[h3 toc=\"Head\"]Tête[/h3] rien") });
    assert.deepEqual(await refreshGuide(db, "druid/balance", { now: NOW, fetch: empty.fetchImpl }), {
      ok: false,
      error: "Guide de Wowhead illisible : aucune table d'objets reconnue.",
    });
    const none = fakeWowhead({});
    assert.deepEqual(await refreshGuide(db, "druid/feral", { now: NOW, fetch: none.fetchImpl }), { ok: false, error: "Guide inconnu." });
    assert.equal(none.calls.length, 0);
    assert.equal(await countRows(db, t.wowheadGuides), 2);
  });
});

describe("listes de wowtbc.gg en base", () => {
  test("lues, gardées à côté des guides, relues comme eux ; un échec garde les anciennes", async () => {
    const { db } = database;
    const url = listDataUrl(FIRE_MAGE);
    const { fetchImpl, calls } = fakeWowhead({ [url]: LISTS });
    assert.deepEqual(await ensureLists(db, FIRE_MAGE, { now: NOW, fetch: fetchImpl }), { ok: true });
    await ensureLists(db, FIRE_MAGE, { now: new Date(NOW.getTime() + 60_000), fetch: fetchImpl, force: true });
    assert.deepEqual(calls.map((call) => [call.url, call.init?.redirect, (call.init?.headers as Record<string, string>)["user-agent"]]), [[url, "manual", "wow-altboard"]]);
    const stored = (await loadGuides(db, [listKey(FIRE_MAGE)])).get("wowtbc/fire-mage");
    assert.equal(stored?.url, "https://wowtbc.gg/warcraftforever/bis-list/fire-mage/");

    const later = new Date(NOW.getTime() + FRESH_MS);
    const down = fakeWowhead({ [url]: 503 });
    assert.deepEqual(await ensureLists(db, FIRE_MAGE, { now: later, fetch: down.fetchImpl }), { ok: false, error: "wowtbc.gg a répondu 503. Les listes lues précédemment restent affichées." });
    const changed = fakeWowhead({ [url]: "<html></html>" });
    assert.deepEqual(await ensureLists(db, FIRE_MAGE, { now: later, fetch: changed.fetchImpl }), {
      ok: false,
      error: "Page de wowtbc.gg illisible : aucune liste reconnue. Les listes lues précédemment restent affichées.",
    });
    const absent = fakeWowhead({});
    assert.deepEqual(await ensureLists(db, findSpec("druid/feral-tank")!, { now: NOW, fetch: absent.fetchImpl }), { ok: false, error: "wowtbc.gg n'a pas de liste pour cette spécialisation." });
    assert.equal(await countRows(db, t.wowheadGuides), 1);
  });
});

describe("BiS de la fiche d'un personnage", () => {
  test("listes sans guide : la section s'ouvre, l'objet possédé est retrouvé", async () => {
    const { db } = database;
    const { id } = await createAgentToken(db, "PC de test");
    await processSync(db, BASE, { tokenId: id, requestId: "test", now: new Date("2026-10-04T14:00:00Z") });
    const [mage] = await db.select({ id: t.characters.id, class: t.characters.class, faction: t.characters.faction }).from(t.characters).where(eq(t.characters.name, "Élodie Brisefer"));
    // Sans caractéristiques, un objet des sacs n'est pas reconnu comme équipement.
    await db.insert(t.itemSpecs).values({ itemId: 1191, itemClass: 4, subclass: 1, inventoryType: 1, itemLevel: 20, requiredLevel: null, allowableClass: null, bonding: 2, levelSource: "era", build: "test" });
    await saveCharacterSpec(db, mage.id, FIRE_MAGE.key, NOW);
    const unread = await loadCharacterBis(db, mage, NOW);
    assert.ok(unread.state === "ready" && unread.view.lists === null && unread.view.guide === null, "rien de lu : la section s'ouvre et demande les listes");
    await ensureLists(db, FIRE_MAGE, { now: NOW, fetch: fakeWowhead({ [listDataUrl(FIRE_MAGE)]: LISTS }).fetchImpl });

    const state = await loadCharacterBis(db, mage, NOW);
    assert.equal(state.state, "ready");
    if (state.state !== "ready" || !state.view.lists) return assert.fail("listes attendues");
    const { view } = state;
    assert.equal(view.guide, null);
    assert.equal(view.items["5274"].name, "Mantelet rose", "nom français relevé par l'addon");
    assert.deepEqual([view.items["99002"].name, view.items["99002"].quality, view.items["99002"].icon], ["Hat of the List", 4, "inv_helmet_02"]);
    const plan = planList({ ...view, choices: {}, lists: state.view.lists.data, list: pickList(state.view.lists.data, null), specs: new Map(), now: NOW });
    assert.deepEqual(plan.rows.map((row) => [row.label, row.pick?.itemId, row.pick?.status.kind, row.owned?.itemId ?? null]), [
      ["Tête", 99002, "missing", 1191],
      ["Épaules", 5274, "equipped", null],
    ]);
    assert.deepEqual(plan.groups.map((group) => group.place.label), ["Sommet d'Hyjal"]);
    assert.deepEqual([view.levels["99002"], view.levels["1191"]], [76, 20], "wowtbc.gg donne le niveau que la table du jeu n'a pas");
    assert.ok(view.levels["5274"] > 0, "niveau d'un objet porté, relevé par l'addon");
  });

  test("listes gardées sans niveau d'objet : relues même récentes", async () => {
    const { db } = database;
    const { fetchImpl, calls } = fakeWowhead({ [listDataUrl(FIRE_MAGE)]: LISTS });
    await ensureLists(db, FIRE_MAGE, { now: NOW, fetch: fetchImpl });
    await ensureLists(db, FIRE_MAGE, { now: NOW, fetch: fetchImpl });
    assert.equal(calls.length, 1);
    await db.update(t.wowheadGuides).set({ data: sql`${t.wowheadGuides.data} - 'levels'` });
    await ensureLists(db, FIRE_MAGE, { now: NOW, fetch: fetchImpl });
    assert.equal(calls.length, 2);
  });

  test("choix d'un personnage : gardés par liste, un anneau à une seule place, effacés avec lui", async () => {
    const { db } = database;
    const { id } = await createAgentToken(db, "PC de test");
    await processSync(db, BASE, { tokenId: id, requestId: "test", now: new Date("2026-10-04T14:00:00Z") });
    const [mage] = await db.select({ id: t.characters.id }).from(t.characters).where(eq(t.characters.name, "Élodie Brisefer"));
    const at = (slot: string, list = "t1", spec = "mage/fire") => ({ characterId: mage.id, spec, list, slot });
    await saveBisChoice(db, at("head"), { itemId: 1191 }, NOW);
    await saveBisChoice(db, at("head"), { enchantId: 22844 }, NOW);
    await saveBisChoice(db, at("head", "pre-raid"), { itemId: 5 }, NOW);
    await saveBisChoice(db, at("head", "t1", "mage/frost"), { itemId: 6 }, NOW);
    await saveBisChoice(db, at("finger 1"), { itemId: 30 }, NOW);
    await saveBisChoice(db, at("finger 1"), { enchantId: 7 }, NOW);
    await saveBisChoice(db, at("finger 2"), { itemId: 30 }, NOW);
    assert.deepEqual(await loadBisChoices(db, mage.id, "mage/fire"), {
      "pre-raid": { head: { itemId: 5, enchantId: null } },
      t1: { head: { itemId: 1191, enchantId: 22844 }, "finger 1": { itemId: null, enchantId: 7 }, "finger 2": { itemId: 30, enchantId: null } },
    });
    // Revenir au conseil : l'autre choix de la place reste, une ligne vide s'en va.
    await saveBisChoice(db, at("head"), { itemId: null }, NOW);
    await saveBisChoice(db, at("finger 2"), { itemId: null }, NOW);
    assert.deepEqual((await loadBisChoices(db, mage.id, "mage/fire")).t1, { head: { itemId: null, enchantId: 22844 }, "finger 1": { itemId: null, enchantId: 7 } });
    await clearBisChoices(db, { characterId: mage.id, spec: "mage/fire", list: "t1" });
    assert.deepEqual(Object.keys(await loadBisChoices(db, mage.id, "mage/fire")), ["pre-raid"]);
    await db.delete(t.characters).where(eq(t.characters.id, mage.id));
    assert.equal(await countRows(db, t.characterBisChoices), 0);
  });

  test("prix des composants : la maison de la faction, un composant jamais vu reste sans prix", async () => {
    const { db } = database;
    const houses = await db
      .insert(t.naowhHouses)
      .values([
        { flavor: "_forever_", houseKey: "r-Horde", realm: "R", side: "Horde" },
        { flavor: "_forever_", houseKey: "r-Alliance", realm: "R", side: "Alliance" },
      ])
      .returning({ id: t.naowhHouses.id });
    await db.insert(t.naowhPrices).values([
      { houseId: houses[0].id, itemId: 14344, lowCopper: 90_000, medianCopper: 100_000, medianAt: NOW },
      { houseId: houses[1].id, itemId: 14344, lowCopper: 20_000, medianCopper: 30_000, medianAt: NOW },
      { houseId: houses[1].id, itemId: 1, lowCopper: 5, medianCopper: 5, medianAt: NOW },
    ]);
    const { reagents, market } = await loadEnchantPrices(db, "Alliance", NOW);
    assert.equal(market, "R · Alliance");
    assert.deepEqual([reagents["14344"].unit, reagents["14344"].basis, reagents["14344"].name], [30_000, "naowh", "Grand éclat brillant"]);
    assert.equal(reagents["16204"].unit, null);
    assert.equal(reagents["1"], undefined, "seulement les composants d'enchantement");
    assert.equal((await loadEnchantPrices(db, "Horde", NOW)).reagents["14344"].unit, 100_000);
  });

  test("sans choix enregistré : spécialisation supposée, jamais retenue ; le choix l'emporte", async () => {
    const { db } = database;
    const { id } = await createAgentToken(db, "PC de test");
    await processSync(db, BASE, { tokenId: id, requestId: "test", now: new Date("2026-10-04T14:00:00Z") });
    const [mage] = await db.select({ id: t.characters.id }).from(t.characters).where(eq(t.characters.name, "Élodie Brisefer"));
    // La mage devient une prêtresse de soins : ses statistiques le disent.
    await db.update(t.characters).set({ class: "PRIEST", level: 60 }).where(eq(t.characters.id, mage.id));
    const stats = { spellPower: 283, healing: 672, attackPower: 160 };
    await db.insert(t.characterStats).values({ characterId: mage.id, ...stats }).onConflictDoUpdate({ target: t.characterStats.characterId, set: stats });
    const priest = { id: mage.id, class: "PRIEST", faction: "Alliance" };
    const read = async () => {
      const state = await loadCharacterBis(db, priest, NOW);
      return state.state === "ready" ? { spec: state.view.spec.key, clue: state.view.guess?.clue } : assert.fail("section attendue");
    };
    assert.deepEqual(await read(), { spec: "priest/holy", clue: "d'après ses statistiques : 672 en soins pour 283 en puissance des sorts" });
    assert.equal(await countRows(db, t.characterBisSpecs), 0, "une supposition n'est pas enregistrée");
    await saveCharacterSpec(db, mage.id, "priest/shadow", NOW);
    assert.deepEqual(await read(), { spec: "priest/shadow", clue: undefined });
    assert.deepEqual(await loadCharacterBis(db, { ...priest, class: null }, NOW), { state: "unsupported" });
  });

  test("spécialisation supposée d'abord, puis le guide comparé à ce que les personnages portent et gardent", async () => {
    const { db } = database;
    const { id } = await createAgentToken(db, "PC de test");
    await processSync(db, BASE, { tokenId: id, requestId: "test", now: new Date("2026-10-04T14:00:00Z") });
    const [mage] = await db.select({ id: t.characters.id, class: t.characters.class, faction: t.characters.faction }).from(t.characters).where(eq(t.characters.name, "Élodie Brisefer"));
    const [warlock] = await db.select({ id: t.characters.id }).from(t.characters).where(eq(t.characters.name, "Bjørn Ångström"));

    const first = await loadCharacterBis(db, mage, NOW);
    assert.ok(first.state === "ready");
    if (first.state !== "ready") return;
    assert.deepEqual(first.specs.map((spec) => spec.key), ["mage/arcane", "mage/fire", "mage/frost"]);
    assert.deepEqual([first.view.spec.key, first.view.guess, first.view.guide], ["mage/frost", { clue: null }, null]);

    // Caractéristiques de test : tissu lié quand équipé, et deux casques de palier 2 (mage, guerrier).
    const spec = (itemId: number, inventoryType: number, allowableClass: number | null = null, bonding = 2) => ({
      itemId,
      itemClass: 4,
      subclass: 1,
      inventoryType,
      itemLevel: itemId > 10_000 ? 76 : 20,
      requiredLevel: null,
      allowableClass,
      bonding,
      levelSource: "era" as const,
      build: "test",
    });
    await db.insert(t.itemSpecs).values([spec(5274, 3), spec(1191, 1), spec(16914, 1, 1 << 7, 1), spec(16963, 1, 1, 1)]);

    await saveCharacterSpec(db, mage.id, "mage/fire", NOW);
    assert.equal(await loadCharacterSpec(db, mage.id), "mage/fire");
    const { fetchImpl } = fakeWowhead({ [guideUrl("mage/fire")]: FIRE, [guideUrl(ONYXIA_LOOT_KEY)]: ONYXIA });
    await ensureGuides(db, "mage/fire", { now: NOW, fetch: fetchImpl });

    const ready = await loadCharacterBis(db, mage, NOW);
    assert.equal(ready.state, "ready");
    if (ready.state !== "ready") return;
    const { view } = ready;
    assert.equal(view.spec.key, "mage/fire");
    assert.ok(view.equipped.includes(5274));
    assert.equal(view.items["5274"].name, "Mantelet rose", "nom français relevé par l'addon");
    assert.equal(view.items["99001"].name, "Hat of the Guide", "nom de Wowhead à défaut");
    assert.deepEqual(
      view.holdings.map((holding) => holding.kind === "character" && [holding.itemKey, holding.characterId]),
      [["1191", warlock.id]],
    );
    assert.equal(view.holders[String(warlock.id)].name, "Bjørn Ångström");
    assert.equal(view.reserve.tete?.[0]?.itemKey, "1191", "meilleur en réserve, d'après la page Équipement");
    assert.equal(view.worn.epaules?.[0]?.name, "Mantelet rose");

    // BiS de mes objets : aucune bulle lue, puis les deux objets décrits par Wowhead.
    assert.equal(view.owned.unread, 2);
    assert.deepEqual(view.owned.items, []);
    assert.equal(view.owned.worn.epaules, "5274");
    const tooltip = (lines: string) =>
      JSON.stringify({ name: "x", quality: 2, icon: "inv", tooltip: `<table><tr><td><!--nstart--><b class="q2">Objet</b><!--nend--><br>${lines}</td></tr></table>`, spells: [] });
    const tooltips: Record<string, string> = {
      [tooltipUrl(5274, null)]: tooltip("+5 Intelligence"),
      [tooltipUrl(1191, null)]: tooltip("+9 Intelligence<br>+10 à la résistance Feu"),
    };
    const read: string[] = [];
    const fetchTooltip: Fetch = async (input) => {
      read.push(String(input));
      const body = tooltips[String(input)];
      return body === undefined ? new Response("", { status: 404 }) : new Response(body, { status: 200, headers: { "content-type": "application/json" } });
    };
    const mageOnly = { id: mage.id, class: "MAGE" };
    assert.deepEqual(await readOwnedTooltips(db, await loadGearPlanner(db, NOW), mageOnly, { now: NOW, budgetMs: 10_000, fetch: fetchTooltip }), { read: 2, left: 0 });
    assert.deepEqual(await readOwnedTooltips(db, await loadGearPlanner(db, NOW), mageOnly, { now: NOW, budgetMs: 10_000, fetch: fetchTooltip }), { read: 0, left: 0 });
    assert.equal(read.length, 2, "une bulle gardée n'est pas relue");
    const described = await loadCharacterBis(db, mage, NOW);
    assert.ok(described.state === "ready");
    if (described.state !== "ready") return;
    assert.equal(described.view.owned.unread, 0);
    assert.deepEqual(described.view.owned.items.map((item) => [item.itemKey, item.stats.stats, item.worn, item.holding?.kind === "character" && item.holding.characterId]).sort(), [
      ["1191", { int: 9, fireRes: 10 }, false, warlock.id],
      ["5274", { int: 5 }, true, false],
    ]);
    const fire = planOwned({ items: described.view.owned.items, classToken: "MAGE", weights: weightsOf("mage/fire")!, mode: "feu", worn: described.view.owned.worn });
    assert.equal(fire.best.picks.find((pick) => pick.place.id === "tete")?.item?.itemKey, "1191");
    assert.equal(fire.best.picks.find((pick) => pick.place.id === "epaules")?.item?.itemKey, "5274");
    assert.deepEqual([fire.best.fireRes, fire.worn.fireRes], [10, 0]);

    const plan = planBis({ ...view, guide: view.guide!.data, specs: new Map(Object.entries(view.specs).map(([key, value]) => [Number(key), value])), content: "tous", now: NOW });
    const [head, shoulders] = plan.rows;
    assert.deepEqual(head.picks.map((pick) => [pick.itemId, pick.status.kind]), [[99001, "missing"]]);
    assert.deepEqual(head.owned.map((entry) => [entry.itemId, entry.status.kind]), [[1191, "transfer"]]);
    assert.deepEqual(head.loot.map((entry) => entry.itemId), [16914], "seul le casque du mage");
    assert.deepEqual(shoulders.picks.map((pick) => pick.status.kind), ["equipped"]);

    // Spécialisation d'une autre classe : le choix ne compte plus, la supposition revient.
    await saveCharacterSpec(db, mage.id, "warrior/fury", NOW);
    const changed = await loadCharacterBis(db, mage, NOW);
    assert.ok(changed.state === "ready" && changed.view.spec.key === "mage/frost" && changed.view.guess !== null);
    // Personnage supprimé : son choix part avec lui.
    await db.delete(t.characters).where(eq(t.characters.id, mage.id));
    assert.equal(await countRows(db, t.characterBisSpecs), 0);
  });
});
