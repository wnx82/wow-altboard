import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { PLANNER_SLOTS } from "@/lib/dashboard/gear-planner";
import { guideMarkup, guideMeta, parseBisGuide, parseRaidLoot, rankLabel, readGatherer, renderText, sectionSlot, SLOT_ORDER } from "./guide";

// Pages réduites aux formes relevées sur Wowhead le 2026-12-10 (guides BiS WoW Forever) : texte du
// guide dans WH.markup.printHtml, noms dans WH.Gatherer.addData.
type GathererData = Record<number, Record<string, Record<string, unknown>>>;

function page(markup: string, gatherer: GathererData = {}, title = "Fury Warrior DPS Best in Slot (BiS) Gear - WoW: Forever - Wowhead") {
  const data = Object.entries(gatherer)
    .map(([type, entries]) => `WH.Gatherer.addData(${type}, 16, ${JSON.stringify(entries)});`)
    .join("\n");
  return `<!DOCTYPE html><html><head><title>${title}</title><script type="application/ld+json">{"@type":"Article","dateModified":"2026-12-05T19:34:41-06:00"}</script></head>
<body><script>${data}</script><script>WH.markup.printHtml(${JSON.stringify(markup).replace(/\//g, "\\/")}, "guide-body", {});</script></body></html>`;
}

const GATHERER: GathererData = {
  1: { 10184: { name_enus: "Onyxia" }, 11502: { name_enus: "Ragnaros" }, 10440: { name_enus: "Baron Rivendare" } },
  3: {
    12640: { name_enus: "Lionheart Helm", quality: 4, icon: "INV_Helmet_36", jsonequip: { slotbak: 1 } },
    20521: { name_enus: "Fury Visor", quality: 3, icon: "inv_helmet_63", jsonequip: { slotbak: 1 } },
    271956: { name_enus: "Shoulders of the League", quality: 4, icon: "inv_shoulder_01", jsonequip: { slotbak: 3 } },
    272106: { name_enus: "Shoulders of the Defilers", quality: 4, icon: "inv_shoulder_02", jsonequip: { slotbak: 3 } },
    18821: { name_enus: "Quick Strike Ring", quality: 4, icon: "inv_jewelry_ring_15", jsonequip: { slotbak: 11 } },
    10250: { name_enus: "Masters Hat", quality: 2, icon: "inv_misc_bandana_03", jsonequip: { slotbak: 1 } },
  },
  5: { 8425: { name_enus: "Voodoo Feathers" } },
  6: { 9785: { name_enus: "Lionheart Helm" } },
  7: { 2557: { name_enus: "Dire Maul" }, 2159: { name_enus: "Onyxia's Lair" }, 2717: { name_enus: "Molten Core" }, 2017: { name_enus: "Stratholme" } },
  8: { 2799: { name_enus: "The League of Arathor" }, 2798: { name_enus: "The Defilers" } },
  15: { 164: { name_enus: "Blacksmithing" } },
};

const TABLE_HEAD = "[tr]\r\n[td background=c11 width=10%][b]Rank[/b][/td]\r\n[td background=c11][b]Item[/b][/td]\r\n[td background=c11][b]Source[/b][/td]\r\n[/tr]";

const MARKUP = [
  '[h2 type=bar toc="BiS"]Best In Slot Gear in Phase 1[/h2]',
  "[table][tr][td]Head[/td][td][item=12640][/td][/tr][/table]",
  '[h3 toc="Head"]Best in Slot Head Armor[/h3]',
  "Our head slot has a clear best pick: [item=99999].",
  `[center][table class=grid width=70%]${TABLE_HEAD}`,
  "[tr][td]BiS[/td][td][item=12640][/td][td][spell=9785] ([skill=164])[/td][/tr]",
  "[tr][td]Great with 2-set[/td][td][item=20521][/td][td]Quest ([zone=2557])[/td][/tr]",
  "[/table][/center]",
  '[h3 toc="Shoulders"]Best in Slot Shoulder Armor[/h3]',
  "[table][tr][td]Great[/td][td][icon name=side_alliance][/icon][item=271956] - [icon name=side_horde][/icon][item=272106][/td]",
  "[td][color=exalted]Exalted[/color] with [icon name=side_alliance][/icon][faction=2799] - [icon name=side_horde][/icon][faction=2798][/td][/tr][/table]",
  '[h3 toc="Rings"]Best in Slot Rings[/h3]',
  "[table][tr][td]BiS[/td][td][item=18821][/td][td][npc=10184] [small][zone=2159][/small][/td][/tr]",
  "[tr][td]BiS[/td][td][item=17063][/td][td][npc=11502] - [zone=2717][/td][/tr]",
  "[tr][td]Good[/td][td][item=13098][/td][td][npc=10440] ([zone=2017])[/td][/tr]",
  "[tr][td]Good[/td][td][item=10250] [color=q2]of Shadow Wrath[/color] [small]random suffix[/small][/td][td]BoE world drop[/td][/tr][/table]",
  '[h3 toc="2H Weapons"]Two-Handed[/h3]',
  "[table][tr][td]BiS[/td][td][item=12784][/td][td]Vendor: [money=1000000][/td][/tr][/table]",
  '[h3 toc="Idols"]Wands[/h3]',
  "[table][tr][td]BiS[/td][td][item=13938][/td][td]Barrow Deeps, second boss[/td][/tr][/table]",
  '[h3 toc="Enchants"]Enchants[/h3]',
  "[table][tr][td][item=16623][/td][td]Enchanting[/td][/tr][/table]",
].join("\r\n");

describe("lecture de la page", () => {
  test("texte du guide : échappements JavaScript compris, le plus long des appels", () => {
    const html = `<script>WH.markup.printHtml("[b]court[\\/b]", "a");</script><script>WH.markup.printHtml("[h3 toc=\\"Head\\"]It\\'s \\u00e9t\\u00e9[\\/h3]\\r\\n", "b");</script>`;
    assert.equal(guideMarkup(html), "[h3 toc=\"Head\"]It's été[/h3]\r\n");
    assert.equal(guideMarkup("<html>aucun guide</html>"), null);
    // Chaîne non terminée : ignorée.
    assert.equal(guideMarkup('WH.markup.printHtml("[b]sans fin'), null);
  });

  test("noms cités : types connus seulement, icône en minuscules, emplacement de l'objet", () => {
    const gatherer = readGatherer(page("", { ...GATHERER, 100: { 1: { name_enus: "Guide" } }, 2: { 5: { name_enus: "" } } }));
    assert.deepEqual(gatherer.item.get(12640), { name: "Lionheart Helm", quality: 4, icon: "inv_helmet_36", inventoryType: 1, side: null });
    assert.equal(gatherer.npc.get(10184)?.name, "Onyxia");
    assert.equal(gatherer.object.size, 0, "un nom vide est ignoré");
  });

  test("titre sans « - Wowhead » et date de mise à jour", () => {
    assert.deepEqual(guideMeta(page("")), { title: "Fury Warrior DPS Best in Slot (BiS) Gear - WoW: Forever", modifiedAt: "2026-12-06T01:34:41.000Z" });
    assert.deepEqual(guideMeta("<title>Wowhead</title>"), { title: "Wowhead", modifiedAt: null });
  });
});

describe("texte d'une source", () => {
  const gatherer = readGatherer(page("", GATHERER));

  test("références remplacées par leur nom, mots courants traduits, montants en or", () => {
    assert.equal(renderText("[spell=9785] ([skill=164])", gatherer), "Lionheart Helm (Blacksmithing)");
    assert.equal(renderText("Quest ([zone=2557])", gatherer), "quête (Dire Maul)");
    assert.equal(renderText("Vendor: [money=1000000]", gatherer), "marchand: 100 po");
    assert.equal(renderText("[money=12345]", gatherer), "1 po 23 pa 45 pc");
    assert.equal(renderText("[color=exalted]Exalted[/color] with [faction=2799]", gatherer), "exalté auprès de The League of Arathor");
    assert.equal(renderText("[npc=10440] or [npc=1]", gatherer), "Baron Rivendare ou PNJ n° 1");
    assert.equal(renderText("[class=1] [url=x]lien[/url]", gatherer), "Guerrier lien");
  });

  test("les mots traduits ne touchent pas les balises", () => {
    assert.equal(renderText("[quest=8425]", gatherer), "Voodoo Feathers");
  });

  test("faction : quêtes en deux versions, marque devant ou derrière le nom, une ligne par possibilité", () => {
    // Formes du guide Feu (mage), 2026-12-10.
    const sides = readGatherer(
      page("", {
        5: {
          4974: { name_enus: "For The Horde!", _side: 2 },
          5102: { name_enus: "General Drakkisath's Demise", _side: 1 },
          9001: { name_enus: "Saving the Best for Last", _side: 1 },
          9014: { name_enus: "Saving the Best for Last", _side: 2 },
          8953: { name_enus: "Anthion's Parting Words", _side: 3 },
          8271: { name_enus: "Hero of the Stormpike", _side: 1 },
          8272: { name_enus: "Hero of the Frostwolf", _side: 2 },
        },
        8: GATHERER[8],
      }),
    );
    assert.equal(renderText("[quest=9001] & [quest=9014] - T0.5 Quest Chain", sides), "Saving the Best for Last (Alliance) & Saving the Best for Last (Horde) - T0.5 chaîne de quêtes");
    assert.equal(
      renderText("[quest=4974] [icon name=side_horde][/icon]\r\n[quest=5102][icon name=side_alliance][/icon]", sides),
      "For The Horde! (Horde) · General Drakkisath's Demise (Alliance)",
    );
    assert.equal(renderText("[icon name=side_alliance][/icon][faction=2799] - [icon name=side_horde][/icon][faction=2798]", sides), "The League of Arathor (Alliance) - The Defilers (Horde)");
    assert.equal(renderText("[quest=8953]\n\nVendor: [money=1000000]\n", sides), "Anthion's Parting Words · marchand: 100 po");
    // Guide Armes (guerrier) : la marque de la Horde collée à la quête de l'Alliance.
    assert.equal(
      renderText("[icon name=side_alliance][quest=8271][/icon][icon name=side_horde] - [quest=8272][/icon]", sides),
      "Hero of the Stormpike (Alliance) - Hero of the Frostwolf (Horde)",
    );
  });

  test("rang : le premier mot traduit", () => {
    assert.equal(rankLabel("BIS"), "BiS");
    assert.equal(rankLabel("Great with 2-set"), "Très bon with 2-set");
    assert.equal(rankLabel("Good"), "Bon");
    assert.equal(rankLabel("Near BiS"), "Near BiS");
  });
});

describe("sections", () => {
  test("les emplacements suivent ceux de la page Équipement", () => {
    assert.deepEqual([...SLOT_ORDER], PLANNER_SLOTS.map((slot) => slot.id));
  });

  test("titres relevés dans les 26 guides", () => {
    const cases: [string, string, string | null, number?][] = [
      ["Head", "WARRIOR", "tete"],
      ["Neck", "WARRIOR", "cou"],
      ["Rings", "WARRIOR", "doigts", 2],
      ["Trinkets", "WARRIOR", "bijoux", 2],
      ["1H Weapons", "WARRIOR", "une-main"],
      ["2H Weapons", "WARRIOR", "deux-mains"],
      ["1H Slow Weapons", "ROGUE", "une-main-lente"],
      ["1H Dagger Weapons", "ROGUE", "dagues"],
      ["Weapons", "MAGE", "armes"],
      ["Offhands", "MAGE", "main-gauche"],
      ["Off Hands", "PRIEST", "main-gauche"],
      ["Shield", "WARRIOR", "bouclier"],
      ["Ranged Weapon", "WARRIOR", "distance"],
      ["Ranged", "HUNTER", "distance"],
      ["Wands", "PRIEST", "baguette"],
      ["Librams", "PALADIN", "relique"],
      ["Idols", "DRUID", "relique"],
      ["Relics", "SHAMAN", "relique"],
      ["Idols", "MAGE", "distance"],
      ["Tier 0.5", "DRUID", null],
      ["Reals Vendor", "DRUID", null],
      ["Rating", "WARLOCK", null],
      ["Sets", "WARLOCK", null],
    ];
    for (const [toc, classToken, id, count = 1] of cases) {
      const slot = sectionSlot(toc, classToken);
      assert.equal(slot?.id ?? null, id, toc);
      if (slot) assert.equal(slot.count, count, toc);
    }
  });
});

describe("guide « Best in Slot »", () => {
  const guide = parseBisGuide(page(MARKUP, GATHERER), "MAGE");

  test("une section par emplacement reconnu, dans l'ordre de la fiche ; les autres sont notées", () => {
    assert.ok(guide);
    assert.deepEqual(
      guide.sections.map((section) => [section.id, section.options.length]),
      [
        ["tete", 2],
        ["epaules", 1],
        ["doigts", 4],
        ["deux-mains", 1],
        ["distance", 1],
      ],
    );
    assert.deepEqual(guide.skipped, ["BiS", "Enchants"]);
    assert.equal(guide.sections.find((section) => section.id === "distance")?.label, "À distance");
  });

  test("lignes : en-tête et objets cités dans le texte ignorés, rang, source et lien", () => {
    const head = guide!.sections[0];
    assert.deepEqual(head.options[0], {
      rank: "BiS",
      variants: [{ itemId: 12640, side: null }],
      note: null,
      source: "Lionheart Helm (Blacksmithing)",
      link: { type: "spell", id: 9785 },
      content: null,
      raid: null,
    });
    assert.equal(head.options[1].rank, "Très bon with 2-set");
    assert.deepEqual(head.options[1].link, { type: "zone", id: 2557 });
  });

  test("un objet par faction", () => {
    const option = guide!.sections[1].options[0];
    assert.deepEqual(option.variants, [
      { itemId: 271956, side: "Alliance" },
      { itemId: 272106, side: "Horde" },
    ]);
    assert.equal(option.note, null);
    assert.equal(option.source, "exalté auprès de The League of Arathor (Alliance) - The Defilers (Horde)");
    assert.deepEqual(option.link, { type: "faction", id: 2799 });
  });

  test("raid reconnu au boss, à la zone, ou à son nom ; suffixe aléatoire en précision", () => {
    const rings = guide!.sections[2].options;
    assert.deepEqual(
      rings.map((option) => [option.content, option.raid]),
      [
        ["onyxia", "Repaire d'Onyxia"],
        ["raid", "Cœur du Magma"],
        [null, null],
        [null, null],
      ],
    );
    assert.equal(rings[2].source, "Baron Rivendare (Stratholme)");
    assert.equal(rings[3].note, "of Shadow Wrath suffixe aléatoire");
    assert.equal(rings[3].source, "butin du monde");
    const wand = guide!.sections[4].options[0];
    assert.deepEqual([wand.content, wand.raid], ["raid", "Barrow Deeps"]);
  });

  test("objets décrits par la page, sous leur identifiant", () => {
    assert.deepEqual(guide!.items["12640"], { name: "Lionheart Helm", quality: 4, icon: "inv_helmet_36", inventoryType: 1 });
    assert.equal(guide!.items["17063"], undefined, "objet que la page ne décrit pas");
  });

  test("page sans guide ou sans table : rien", () => {
    assert.equal(parseBisGuide("<html></html>", "MAGE"), null);
    assert.deepEqual(parseBisGuide(page("[h3 toc=\"Head\"]Tête[/h3] du texte seulement"), "MAGE")?.sections, []);
  });
});

describe("butin d'un raid", () => {
  const LOOT = [
    '[h2 type=bar toc="Boss Strategy"]Onyxia[/h2]',
    "[table][tr][td][item=1][/td][/tr][/table]",
    '[h2 type=bar toc="Loot"]Onyxia\'s Lair Loot & Rewards[/h2]',
    "Onyxia is expected to drop her head: [item=18422].",
    '[tabs name="onyxialoot"][tab name="Tier 2 Helms"][table][tr][td][item=16963][/td][td][class=1][/td][/tr][/table][/tab]',
    "[tab name=\"Weapons\"][grid type=card][item=17068 card][item=16963 card][/grid][/tab][/tabs]",
    '[h2 type=bar toc="Preparation"]Preparing[/h2]',
    "[table][tr][td][item=13457][/td][/tr][/table]",
  ].join("\r\n");

  test("les objets des onglets de la section Loot, sans ceux des phrases ni des autres sections", () => {
    const loot = parseRaidLoot(page(LOOT, { 3: { 17068: { name_enus: "Deathbringer", quality: 4, icon: "inv_axe_09", jsonequip: { slotbak: 13 } } } }));
    assert.deepEqual(loot?.itemIds, [16963, 17068]);
    assert.deepEqual(loot?.items, { 17068: { name: "Deathbringer", quality: 4, icon: "inv_axe_09", inventoryType: 13 } });
  });

  test("la table sous un sous-titre de la section Loot est lue, celle de la section suivante non", () => {
    const loot = LOOT.replace(/\[tabs[\s\S]*\[\/tabs\]/, '[h3 toc="Onyxia Loot Table"]Onyxia Loot Table[/h3][table][tr][td][item=228166][/td][/tr][tr][td][item=17075][/td][/tr][/table]');
    assert.deepEqual(parseRaidLoot(page(loot))?.itemIds, [228166, 17075]);
  });

  test("pas de section Loot : rien", () => {
    assert.equal(parseRaidLoot(page('[h2 toc="Quick Facts"]Faits[/h2][table][tr][td][item=1][/td][/tr][/table]')), null);
  });
});
