import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Holding } from "@/lib/dashboard/inventory-view";
import type { GearSpec } from "../gear";
import { applyChoice, type ListChoices, type ListPlan, pickList, planList } from "./list-plan";
import { type BisLists, listLabel, parseBisLists } from "./lists";
import { bossPortrait, itemSource, placeTones, readPlace } from "./sources";
import { BOSSES } from "./sources-data";
import { BIS_SPECS, findSpec, guideUrl, isGuideKey, listDataUrl, listKey } from "./specs";
import { weightsOf } from "./weights";

type Source = { id: number; ilvl?: number; name?: string; slot?: string; source?: string; source_type?: string; rarity?: string; icon?: string };

/** page-data.json de wowtbc.gg réduit à ce qui sert. */
const page = (bisList: Record<string, unknown>, gearData: Source[] = [], enchantsData: unknown[] = []) =>
  JSON.stringify({ result: { pageContext: { spec: "affliction-warlock", bisList: { class: "warlock", spec: "affliction", caps: { 60: {} }, simmed: true, ...bisList }, gearData: gearData.map((item) => ({ name: `Item ${item.id}`, ...item })), enchantsData } } });

const options = (...ids: (number | [number, number])[]) =>
  ids.map((entry, index) => (Array.isArray(entry) ? { id: entry[0], name: "x", alternative: true, delta: entry[1] } : { id: entry, name: "x", alternative: index > 0 }));

const WARLOCK = page(
  {
    "pre-raid": { gear: { head: options(1, [2, -1]), "off hand": options(9) }, enchants: {} },
    "pre-raid-realistic": { gear: { head: options(2) }, enchants: {} },
    t1: {
      gear: {
        head: options(10, [11, 0], [12, -0.5]),
        neck: options(13),
        waist: options(20, 21),
        "finger 1": options(30, [31, -1]),
        "finger 2": options(30, [31, 0], [32, -2]),
        weapon: options(40, [42, -3]),
        ranged: options(41),
      },
      enchants: { head: { id: 900, name: "Arcanum of Focus" }, weapon: { id: 901, name: "Enchant 2H Weapon - Spellblasting" } },
      offHandOptions: options(9, [50, -0.5]),
    },
  },
  [
    { id: 1, source: "General Drakkisath", source_type: "Blackrock Spire: Upper", rarity: "rare", icon: "INV_Helmet_62", slot: "head" },
    { id: 2, source: "Tailoring", source_type: "Crafted" },
    { id: 9, source: "Onyxia", source_type: "Onyxia's Lair" },
    { id: 10, source: "Sylvestris Dusksong", source_type: "Hyjal Summit", rarity: "epic" },
    { id: 11, source: "Umbrinoth", source_type: "Barrow Deeps" },
    { id: 12, source: "World drop" },
    { id: 13, source: "The Wild King", source_type: "Hyjal Summit" },
    { id: 20, source: "Frostwolf Clan - Honored", source_type: "Reputation" },
    { id: 21, source: "Stormpike Guard - Honored", source_type: "Reputation" },
    { id: 30, source: "Darkmaster Gandling", source_type: "Scholomance" },
    { id: 31, source: "Trash drop", source_type: "Scholomance" },
    { id: 32, source: "The Princess Saved?", source_type: "Quest (Horde)" },
    { id: 40, source: "Kathris the Haunted", source_type: "Hyjal Summit", slot: "two-hand" },
    { id: 41, source: "Vectus", source_type: "Scholomance" },
    { id: 42, source: "Vectus", source_type: "Scholomance", slot: "one-hand" },
    { id: 50, source: "Pix Xizzix (STV)", source_type: "75 Tarnished Undermine Real" },
    { id: 777, name: "Objet que rien ne cite", ilvl: 66 },
  ],
  [
    { id: 900, name: "Arcanum of Focus", text: "Healing and Spell Damage +8" },
    { id: 901, name: "Enchant 2H Weapon - Spellblasting", text: "+65 Spell Power" },
    { id: 902, name: "Enchant Cloak - Agility", text: "+5 Agility" },
  ],
);

const parsed = parseBisLists(WARLOCK)!;
const NOW = new Date("2026-12-30T12:00:00Z");
const BOUND: GearSpec = { itemClass: 4, subclass: 1, inventoryType: 1, itemLevel: 76, requiredLevel: 60, allowableClass: null, bonding: 1 };
const bag = (itemId: number, characterId: number): Holding => ({ kind: "character", itemKey: String(itemId), characterId, location: "bags", quantity: 1, expiresAt: null }) as Holding;

const plan = (over: Partial<Parameters<typeof planList>[0]> = {}): ListPlan =>
  planList({ lists: parsed, list: pickList(parsed, "t1"), character: { id: 1, classToken: "WARLOCK", faction: "Alliance" }, equipped: [], holdings: [], specs: new Map(), now: NOW, ...over });

describe("listes de wowtbc.gg", () => {
  test("lues dans l'ordre pré-BiS accessible, pré-BiS, palier, avec les seuls objets et enchantements cités", () => {
    assert.deepEqual(parsed.lists.map((list) => list.id), ["pre-raid-realistic", "pre-raid", "t1"]);
    assert.deepEqual(parsed.lists[1].slots[0], { id: "head", slot: "tete", options: [{ itemId: 1, delta: null }, { itemId: 2, delta: -1 }], enchant: null, optional: false });
    assert.equal(parsed.items["777"], undefined);
    assert.deepEqual(parsed.items["1"], { name: "Item 1", quality: 3, icon: "inv_helmet_62", twoHand: false, source: "General Drakkisath", place: "Blackrock Spire: Upper" });
    assert.deepEqual(Object.keys(parsed.enchants), ["900", "901"]);
    const offHand = parsed.lists[2].slots.find((slot) => slot.id === "off hand");
    assert.equal(offHand?.optional, true, "main gauche facultative avec une arme à deux mains");
    assert.equal(parsed.lists[1].slots[1].optional, false);
  });

  test("un palier à venir est reconnu, un contenu inattendu est refusé", () => {
    const later = parseBisLists(page({ t2: { gear: { head: options(1) } }, "t2.5": { gear: { head: options(1) } }, bonus: { gear: { head: options(1) } }, t1: { gear: { head: [{ id: "x" }] } } }))!;
    assert.deepEqual(later.lists.map((list) => list.id), ["t2", "t2.5"]);
    assert.equal(pickList(later, "t1").id, "t2.5", "liste absente : le dernier palier");
    assert.equal(listLabel("t2.5").label, "BiS T2,5");
    for (const body of ["<html>", "{}", "null", page({}), page({ t1: { gear: { tail: options(1) } } })]) assert.equal(parseBisLists(body), null);
  });
});

describe("provenance d'un objet", () => {
  test("boss, monstres, artisanat, quête, réputation, marchand", () => {
    const boss = itemSource({ source: "Kathris the Haunted", place: "Hyjal Summit" });
    assert.deepEqual([boss.kind, boss.title, boss.detail, boss.place?.kind], ["boss", "Kathris the Haunted", "Sommet d'Hyjal", "raid"]);
    assert.equal(boss.image.crop, "shot");
    const upper = itemSource({ source: "General Drakkisath", place: "Blackrock Spire: Upper" });
    assert.deepEqual([upper.title, upper.english, upper.detail, upper.image.crop], ["Général Drakkisath", "General Drakkisath", "Sommet du pic Rochenoire", "model"]);
    assert.deepEqual([itemSource({ source: "Trash drop", place: "Stratholme" }).kind, itemSource({ source: "World drop", place: null }).title], ["trash", "Butin du monde"]);
    const rare = itemSource({ source: "Duggan Wildhammer", place: "Eastern Plaguelands (Rare Spawn, Horde)" });
    assert.deepEqual([rare.detail, rare.side, rare.place?.key], ["Maleterres de l'Est · monstre rare", "Horde", "Eastern Plaguelands"]);
    const craft = itemSource({ source: "Tailoring", place: "Crafted" });
    assert.deepEqual([craft.title, craft.detail, craft.place], ["Couture", "Artisanat", null]);
    const quest = itemSource({ source: "The Princess Saved?", place: "Quest (Horde)" });
    assert.deepEqual([quest.title, quest.detail, quest.side], ["The Princess Saved?", "Quête de la Horde", "Horde"]);
    const both = itemSource({ source: "Silverwing Sentinels / Warsong Outriders - Exalted", place: "Reputation" });
    assert.deepEqual([both.title, both.detail, both.side], ["Sentinelles d'Aile-argent / Voltigeurs chanteguerres", "Réputation · Exalté", null]);
    assert.equal(itemSource({ source: "Stormpike Guard - Honored", place: "Reputation" }).side, "Alliance");
    const vendor = itemSource({ source: "Pix Xizzix (STV)", place: "125 Tarnished Undermine Real" });
    assert.deepEqual([vendor.title, vendor.detail], ["Pix Xizzix (Strangleronce)", "125 réaux de Terremine ternis"]);
    assert.equal(itemSource(undefined).title, "Source inconnue");
  });

  test("lieux regroupés sous un même nom, un lieu inconnu gardé tel quel", () => {
    assert.equal(readPlace("The Shaper's Terrace").key, readPlace("Shaper's Terrace").key);
    assert.equal(readPlace("Azshara (Rare Spawn)").key, "Azshara");
    assert.deepEqual(readPlace("Black Temple"), { key: "Black Temple", label: "Black Temple", english: "Black Temple", kind: "instance" });
  });

  test("teintes : les raids toujours et toujours les mêmes, un donjon à partir de deux pièces", () => {
    const tones = placeTones([
      { place: readPlace("Scholomance"), count: 3 },
      { place: readPlace("Stratholme"), count: 1 },
      { place: readPlace("Onyxia's Lair"), count: 1 },
      { place: readPlace("Dire Maul: West"), count: 4 },
    ]);
    assert.deepEqual([...tones].sort(), [["Dire Maul: West", 4], ["Onyxia's Lair", 3], ["Scholomance", 5]]);
  });

  test("adresses des portraits : seulement les trois dossiers permis, un boss inconnu n'en a pas", () => {
    const allowed = /^https:\/\/(?:render\.worldofwarcraft\.com\/eu\/npcs\/zoom\/creature-display-\d+\.jpg|wow\.zamimg\.com\/uploads\/screenshots\/small\/\d+\.(?:jpg|png|webp)|wow\.zamimg\.com\/modelviewer\/classicplus\/webthumbs\/npc\/\d+\/\d+\.webp)$/;
    for (const name of Object.keys(BOSSES)) {
      const portrait = bossPortrait(name);
      if (portrait) assert.match(portrait.src, allowed, name);
      assert.doesNotMatch(BOSSES[name].fr ?? "", /^\[|\]$/, name);
    }
    assert.equal(bossPortrait("Personne"), null);
  });
});

describe("liste vue d'un personnage", () => {
  test("objet conseillé, provenance et lieux regroupés", () => {
    const { rows, groups, elsewhere, counts } = plan();
    assert.deepEqual(rows.map((row) => [row.label, row.pick?.itemId ?? null]), [
      ["Tête", 10],
      ["Cou", 13],
      ["Taille", 21],
      ["Anneau 1", 30],
      ["Anneau 2", 31],
      ["Arme à deux mains", 40],
      ["Main gauche", null],
      ["Baguette", 41],
    ]);
    assert.deepEqual(groups.map((group) => [group.place.label, group.tone, group.entries.map((entry) => entry.label)]), [
      ["Scholomance", 4, ["Anneau 1", "Anneau 2", "Baguette"]],
      ["Sommet d'Hyjal", 1, ["Tête", "Cou", "Arme à deux mains"]],
    ]);
    assert.deepEqual(elsewhere.map((entry) => entry.label), ["Taille"]);
    assert.deepEqual(counts, { picks: 7, equipped: 0, held: 0, transfer: 0, missing: 7 }, "la main gauche facultative ne compte pas");
    assert.deepEqual(rows[6].options.map((entry) => entry.itemId), [9, 50]);
    assert.equal(rows[6].empty, "deux-mains");
  });

  test("objets de l'autre faction écartés, sauf déjà possédés", () => {
    const horde = plan({ character: { id: 1, classToken: "WARLOCK", faction: "Horde" } });
    assert.equal(horde.rows[2].pick?.itemId, 20);
    assert.ok(horde.rows[4].options.some((entry) => entry.itemId === 32));
    assert.ok(!plan().rows[4].options.some((entry) => entry.itemId === 32));
    assert.equal(plan({ equipped: [20] }).rows[2].pick?.itemId, 20);
  });

  test("porté, gardé, chez un autre personnage, lié à un autre", () => {
    const { rows, counts } = plan({ equipped: [13], holdings: [bag(10, 1), bag(30, 2), bag(40, 2), bag(12, 2)], specs: new Map([[40, BOUND]]) });
    const status = new Map(rows.map((row) => [row.label, row.pick?.status.kind]));
    assert.deepEqual([status.get("Tête"), status.get("Cou"), status.get("Anneau 1"), status.get("Arme à deux mains")], ["held", "equipped", "transfer", "bound"]);
    assert.deepEqual(counts, { picks: 7, equipped: 1, held: 1, transfer: 1, missing: 4 });
    assert.equal(rows[0].owned, null, "un objet déjà gardé n'appelle pas de solution d'attente");
    const waiting = plan({ holdings: [bag(12, 1), bag(11, 2)] });
    assert.equal(waiting.rows[0].owned?.itemId, 11, "le mieux classé des objets possédés");
    assert.deepEqual(waiting.rows[0].options.map((entry) => entry.itemId), [10, 11, 12], "toutes les possibilités, l'objet retenu compris");
  });

  const choose = (itemId: number) => ({ itemId, enchantId: null });
  const picks = (choices: ListChoices) => new Map(plan({ choices }).rows.map((row) => [row.label, [row.pick?.itemId ?? null, row.chosen]]));

  test("un choix remplace le conseil, et les lieux à visiter suivent", () => {
    const chosen = plan({ choices: { head: choose(12) } });
    assert.deepEqual([chosen.rows[0].pick?.itemId, chosen.rows[0].chosen], [12, true]);
    assert.ok(!chosen.groups.some((group) => group.entries.some(({ entry }) => entry.itemId === 10)));
    assert.deepEqual(picks({ head: choose(999) }).get("Tête"), [10, false], "objet que la liste ne cite plus : le conseil revient");
    assert.deepEqual(picks({ head: { itemId: null, enchantId: 5 } }).get("Tête"), [10, false]);
  });

  test("objet cité deux fois à un emplacement : une seule possibilité", () => {
    const list = pickList(parsed, "t1");
    const twice = { ...list, slots: list.slots.map((slot) => (slot.id === "head" ? { ...slot, options: [...slot.options, slot.options[0]] } : slot)) };
    assert.deepEqual(plan({ list: twice }).rows[0].options.map((entry) => entry.itemId), [10, 11, 12]);
  });

  test("anneaux : un objet choisi à une place n'est plus proposé à l'autre", () => {
    const rings = picks({ "finger 2": choose(30) });
    assert.deepEqual(rings.get("Anneau 2"), [30, true]);
    assert.notEqual(rings.get("Anneau 1")?.[0], 30);
    const moved = applyChoice({ "finger 1": { itemId: 30, enchantId: 7 }, head: choose(30) }, "finger 2", { itemId: 30 });
    assert.deepEqual(moved, { "finger 1": { itemId: null, enchantId: 7 }, head: choose(30), "finger 2": choose(30) });
    assert.deepEqual(applyChoice({ head: choose(12) }, "head", { enchantId: 7 }), { head: { itemId: 12, enchantId: 7 } });
  });

  test("armes : une main choisie rend la main gauche, deux mains la vident", () => {
    const oneHand = plan({ choices: { weapon: choose(42) } });
    const off = oneHand.rows.find((row) => row.slot.id === "off hand")!;
    assert.deepEqual([off.pick?.itemId, off.empty], [9, null]);
    assert.equal(plan({ choices: { "off hand": choose(50) } }).rows[6].pick, null, "arme conseillée à deux mains : la main gauche choisie attend");
    assert.equal(plan({ choices: { weapon: choose(42), "off hand": choose(50) } }).rows[6].pick?.itemId, 50);
  });
});

test("niveau d'objet gardé pour tous les objets, cités ou non", () => {
  assert.deepEqual(parsed.levels, { 777: 66 });
});

describe("spécialisations", () => {
  test("chaque spécialisation a ses listes et ses poids ; un guide Wowhead seulement quand il existe", () => {
    assert.equal(BIS_SPECS.length, 30);
    assert.equal(new Set(BIS_SPECS.map((spec) => spec.wowtbc)).size, 30);
    for (const spec of BIS_SPECS) {
      assert.ok(weightsOf(spec.key), spec.key);
      assert.ok(listKey(spec).length <= 60 && spec.key.length <= 60, "taille admise par la base");
      assert.equal(isGuideKey(spec.key), spec.wowhead);
    }
    assert.deepEqual(BIS_SPECS.filter((spec) => !spec.wowhead).map((spec) => spec.key), ["paladin/shockadin", "hunter/survival-melee", "druid/feral-dps", "druid/feral-tank"]);
    const affliction = findSpec("warlock/affliction")!;
    assert.equal(listDataUrl(affliction), "https://wowtbc.gg/page-data/warcraftforever/bis-list/affliction-warlock/page-data.json");
    assert.equal(guideUrl(affliction.key), "https://www.wowhead.com/forever/guide/classes/warlock/affliction/bis-gear");
  });

  test("les données gardées ne contiennent que ce que le type annonce", () => {
    const keys: (keyof BisLists)[] = ["lists", "items", "enchants", "levels"];
    assert.deepEqual(Object.keys(parsed), keys);
  });
});
