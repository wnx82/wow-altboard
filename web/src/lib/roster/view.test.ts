import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildRosterView, type RosterCharacterRecord, type RosterSlotRecord, suggestLinks, type SlotRow } from "./view";

const profession = (skillLine: number, rank: number | null, name = `Métier ${skillLine}`) => ({ skillLine, name, rank, maxRank: 300, isPrimary: true });

function character(id: number, accountId: number, classToken: string, level: number, professions: RosterCharacterRecord["professions"] = []): RosterCharacterRecord {
  return { id, name: `Perso${id}`, realm: "Forever", class: classToken, level, hidden: false, accountId, professions };
}

function slot(id: number, accountId: number, classToken: string, professions: number[], characterId: number | null = null, position = id): RosterSlotRecord {
  return { id, accountId, position, classToken, professions, characterId };
}

const ACCOUNTS = [
  { id: 1, label: "Aedot", featured: false },
  { id: 2, label: "Aekiss", featured: true },
  { id: 3, label: "Vide", featured: false },
];

describe("plan des personnages", () => {
  test("lien proposé : même compte et même classe, les métiers communs d'abord", () => {
    const slots = [slot(1, 1, "MAGE", [197, 333]), slot(2, 1, "MAGE", [171, 182]), slot(3, 1, "WARLOCK", [197]), slot(4, 2, "MAGE", [197])];
    const characters = [
      character(10, 1, "MAGE", 30, [profession(171, 50)]),
      character(11, 1, "MAGE", 12, [profession(197, 40), profession(333, 20)]),
      character(12, 2, "WARLOCK", 60),
    ];
    // Le mage niv. 12 partage deux métiers avec le n° 1 ; le niv. 30, l'alchimie du n° 2.
    assert.deepEqual([...suggestLinks(slots, characters)], [
      [1, 11],
      [2, 10],
    ]);
    // Un personnage déjà lié n'est plus proposé.
    assert.deepEqual([...suggestLinks([...slots.slice(0, 2), slot(5, 1, "MAGE", [], 11)], characters)], [[2, 10]]);
  });

  test("emplacements créés, à créer, proposés et personnages hors plan", () => {
    const view = buildRosterView({
      accounts: ACCOUNTS,
      characters: [
        character(10, 1, "WARLOCK", 25, [profession(197, 152, "Couture"), profession(186, 40, "Minage")]),
        character(11, 1, "MAGE", 8),
        character(12, 1, "ROGUE", 5),
      ],
      slots: [slot(1, 1, "WARLOCK", [197, 393], 10), slot(2, 1, "MAGE", [197, 333]), slot(3, 1, "DRUID", [171, 182])],
      heritage: [],
      cooldowns: [],
    });
    // Comptes avec un plan ou des personnages seulement ; le favori d'abord.
    assert.deepEqual(
      view.accounts.map((account) => account.label),
      ["Aedot"],
    );
    const [aedot] = view.accounts;
    assert.deepEqual([aedot.slots, aedot.created, aedot.toCreate, aedot.unplanned, aedot.suggestions], [3, 1, 2, 1, 1]);
    const [warlock, mage, druid] = aedot.rows as SlotRow[];
    assert.equal(warlock.character?.name, "Perso10");
    assert.deepEqual(
      warlock.professions.map((p) => [p.name, p.rank, p.status]),
      [
        ["Couture", 152, "learned"],
        ["Dépeçage", null, "missing"],
      ],
    );
    assert.deepEqual(warlock.offPlan, [{ skillLine: 186, name: "Minage", rank: 40 }]);
    assert.equal(mage.character, null);
    assert.equal(mage.suggestion?.id, 11);
    assert.deepEqual(mage.linkOptions, [{ id: 11, name: "Perso11", level: 8 }]);
    assert.deepEqual(
      druid.professions.map((p) => p.status),
      ["planned", "planned"],
    );
    // Le mage proposé n'est pas répété hors plan ; le voleur, si.
    assert.deepEqual(
      aedot.rows.filter((row) => row.kind === "unplanned").map((row) => row.character.id),
      [12],
    );
  });

  test("points d'héritage : atteints en synchro ou cochés, désignation par défaut ou choisie", () => {
    const view = buildRosterView({
      accounts: ACCOUNTS,
      characters: [character(10, 1, "WARLOCK", 25, [profession(197, 150, "Couture")]), character(11, 1, "MAGE", 20, [profession(197, 90, "Couture"), profession(333, 60, "Enchantement")])],
      slots: [slot(1, 1, "WARLOCK", [197, 393], 10), slot(2, 1, "MAGE", [197, 333], 11), slot(3, 1, "PALADIN", [186, 164]), slot(4, 1, "WARRIOR", [164, 202])],
      heritage: [
        { accountId: 1, skillLine: 164, slotId: 4, checkedAt: null },
        { accountId: 1, skillLine: 333, slotId: null, checkedAt: new Date("2026-12-08T10:00:00Z") },
      ],
      cooldowns: [],
    });
    const heritage = view.accounts[0].heritage!;
    const byName = Object.fromEntries(heritage.entries.map((entry) => [entry.name, entry]));
    assert.deepEqual(
      heritage.entries.map((entry) => entry.name),
      ["Couture", "Alchimie", "Enchantement", "Travail du cuir", "Forge", "Ingénierie"],
    );
    // Couture : premier du plan (démoniste), atteint par synchro.
    assert.equal(byName.Couture.slot?.slotId, 1);
    assert.equal(byName.Couture.done, "sync");
    assert.deepEqual(byName.Couture.options.map((option) => option.label), ["n° 1 · Perso10", "n° 2 · Perso11"]);
    // Enchantement : 60 seulement, mais coché à la main.
    assert.deepEqual([byName.Enchantement.done, byName.Enchantement.rank], ["manual", 60]);
    // Forge : le guerrier choisi plutôt que le paladin, premier du plan.
    assert.deepEqual([byName.Forge.slot?.slotId, byName.Forge.chosen, byName.Forge.slot?.character], [4, true, null]);
    assert.equal(byName.Alchimie.slot, null);
    assert.deepEqual([heritage.points, heritage.max, heritage.gain], [2, 6, 2]);
    assert.deepEqual(view.heritage, { points: 2, max: 6, remaining: 4 });
    // Les badges d'héritage suivent la désignation.
    const rows = view.accounts[0].rows as SlotRow[];
    assert.deepEqual(rows[0].heritage, [{ skillLine: 197, done: true }]);
    assert.deepEqual(rows[1].heritage, [{ skillLine: 333, done: true }]);
    assert.deepEqual(rows[3].heritage, [
      { skillLine: 164, done: false },
      { skillLine: 202, done: false },
    ]);
    // Points encore à gagner : aucun pour le démoniste et le mage (acquis), deux pour le guerrier
    // (forge choisie, ingénierie en premier), aucun pour le paladin (sa forge revient au guerrier).
    assert.deepEqual(
      rows.map((row) => row.heritageGain),
      [0, 0, 0, 2],
    );
  });

  test("cooldowns à terme : personnages prévus par compte, et ceux qui les font déjà", () => {
    const view = buildRosterView({
      accounts: ACCOUNTS,
      characters: [character(10, 1, "WARLOCK", 60), character(20, 2, "PRIEST", 60)],
      slots: [slot(1, 1, "WARLOCK", [197, 393], 10), slot(2, 1, "MAGE", [197, 333]), slot(3, 1, "SHAMAN", [171, 165]), slot(4, 2, "PRIEST", [171, 182], 20)],
      heritage: [],
      cooldowns: [
        { accountId: 1, characterId: 10, spells: [18560] },
        { accountId: 1, characterId: 10, spells: [18560, 18562] },
        { accountId: 2, characterId: 20, spells: [17187] },
      ],
    });
    assert.deepEqual(
      view.planned.map((account) => account.label),
      ["Aekiss", "Aedot"],
    );
    assert.deepEqual(
      view.cooldowns.map((cooldown) => [cooldown.key, cooldown.perAccount.map((entry) => [entry.planned, entry.active]), cooldown.planned, cooldown.active]),
      [
        [
          "mooncloth",
          [
            [0, 0],
            [2, 1],
          ],
          2,
          1,
        ],
        [
          "arcanite",
          [
            [1, 1],
            [1, 0],
          ],
          2,
          1,
        ],
        [
          "salt",
          [
            [0, 0],
            [1, 0],
          ],
          1,
          0,
        ],
      ],
    );
  });
});
