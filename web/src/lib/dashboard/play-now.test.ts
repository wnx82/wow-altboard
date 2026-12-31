import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { ChecklistItem } from "@/lib/checklists/store";
import type { CooldownRow } from "@/lib/professions/board";
import { playNow, type PlayNowInput } from "./play-now";
import type { CharacterListItem } from "./queries";
import type { WatchFacts } from "./watch";

const NOW = new Date("2026-12-23T12:00:00Z");
const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

const character = (id: number, extra: Partial<CharacterListItem> = {}): CharacterListItem => ({
  id,
  name: `Perso${id}`,
  realm: "WoW Forever",
  class: "MAGE",
  race: null,
  faction: "Alliance",
  level: 30,
  xp: 0,
  xpMax: 47_400,
  restedXp: null,
  guild: null,
  zone: "Hurlevent",
  moneyCopper: 0,
  itemLevel: null,
  hidden: false,
  account: { id: 1, label: "Compte" } as CharacterListItem["account"],
  machines: [],
  professions: [],
  goals: { done: 0, total: 0 },
  tags: [],
  note: null,
  sourceLastSeenAt: NOW.toISOString(),
  lastSyncAt: NOW.toISOString(),
  ...extra,
});
const facts = (extra: Partial<WatchFacts> = {}): WatchFacts => ({ bagSlotsUsed: 10, bagSlotsTotal: 40, bankAt: NOW, equippedSlots: null, mail: null, ...extra });
const row = (characterId: number, extra: Partial<CooldownRow> = {}) =>
  ({ characterId, groupLabel: "Étoffe lunaire", expiresAt: inHours(-2).toISOString(), settled: "ready", spells: [18560], profitCopper: null, ...extra }) as CooldownRow;
const task = (period: "daily" | "weekly", characterId: number, done = false): ChecklistItem => ({ id: 1, label: "Tâche", period, periodStart: "2026-12-23", members: [{ characterId, done }] });
const run = (input: Partial<PlayNowInput>) =>
  playNow({ characters: [], facts: new Map(), cooldowns: [], soonSeconds: 3_600, watchedSpells: [18560], checklist: [], weeklyResetAt: inHours(72), ...input }, NOW);

describe("qui jouer maintenant", () => {
  test("rien à faire : personne n'est proposé", () => {
    assert.deepEqual(run({ characters: [character(1)], facts: new Map([[1, facts()]]) }), []);
  });

  test("cooldown suivi avant un autre, disponible avant probable, jamais en recharge", () => {
    const list = run({
      characters: [character(1), character(2), character(3), character(4)],
      cooldowns: [
        row(1, { groupLabel: "Transmutation", spells: [11479] }),
        row(2),
        row(3, { expiresAt: null, settled: "likely" }),
        row(4, { expiresAt: inHours(5).toISOString() }),
      ],
    });
    assert.deepEqual(
      list.map((entry) => [entry.character.id, entry.reasons[0].text]),
      [
        [2, "Étoffe lunaire disponible"],
        [3, "Étoffe lunaire probablement disponible"],
        [1, "Transmutation disponible"],
      ],
    );
  });

  test("plusieurs cooldowns : le plus important nommé, les autres comptés", () => {
    const [entry] = run({ characters: [character(1)], cooldowns: [row(1, { groupLabel: "Transmutation", spells: [11479] }), row(1), row(1, { groupLabel: "Sel", spells: [-15846] })] });
    assert.equal(entry.reasons[0].text, "Étoffe lunaire disponible et 2 autres cooldowns");
    assert.equal(entry.score, 44);
  });

  test("repos : plein d'abord, puis selon le pourcentage ; jamais sous le niveau 10 ni au niveau 60", () => {
    const list = run({
      characters: [
        character(1, { restedXp: 71_100 }),
        character(2, { restedXp: 40_000 }),
        character(3, { restedXp: 10_000 }),
        character(4, { level: 5, xpMax: 2_800, restedXp: 4_200 }),
        character(5, { level: 60, xpMax: 217_400, restedXp: 300_000 }),
      ],
    });
    assert.deepEqual(
      list.map((entry) => [entry.character.id, entry.reasons[0].text]),
      [
        [1, "Repos plein, plus rien à gagner en attendant"],
        [2, "Repos 84 % · ≈ 40 000 XP"],
      ],
    );
  });

  test("courrier : plus pressant dans les 24 heures ; au-delà de trois jours, rien", () => {
    const mail = (hours: number, items = 2) => facts({ mail: { items, nextExpiry: inHours(hours) } });
    const list = run({ characters: [character(1), character(2), character(3), character(4)], facts: new Map([[1, mail(60, 1)], [2, mail(20)], [3, mail(0.5)], [4, mail(100)]]) });
    assert.deepEqual(
      list.map((entry) => entry.reasons[0].text),
      ["Courrier : 2 objets expirent dans 20 h", "Courrier : 2 objets expirent dans moins d'une heure", "Courrier : 1 objet expire dans 2 j"],
    );
    assert.equal(list[0].reasons[0].href, "/inventory?perso=2&bientot=1");
  });

  test("listes : la semaine ne presse que la veille de la remise à zéro ; une tâche faite ne compte pas", () => {
    const input = { characters: [character(1), character(2), character(3)], checklist: [task("daily", 1), task("weekly", 2), task("daily", 3, true)] };
    assert.deepEqual(
      run(input).map((entry) => [entry.character.id, entry.reasons[0].text]),
      [[1, "À faire : 1 tâche du jour"]],
    );
    assert.deepEqual(
      run({ ...input, weeklyResetAt: inHours(10) }).map((entry) => entry.character.id),
      [1, 2],
    );
  });

  test("les raisons s'additionnent, la plus lourde d'abord ; des sacs pleins seuls ne suffisent pas", () => {
    const full = facts({ bagSlotsUsed: 40 });
    const list = run({ characters: [character(1), character(2, { restedXp: 71_100 })], facts: new Map([[1, full], [2, full]]), checklist: [task("daily", 2)] });
    assert.deepEqual(
      list.map((entry) => [entry.character.id, entry.reasons.map((reason) => reason.kind)]),
      [[2, ["rest", "checklist", "bags"]]],
    );
  });

  test("un personnage masqué dans l'addon n'est jamais proposé", () => {
    assert.deepEqual(run({ characters: [character(1, { hidden: true })], cooldowns: [row(1)] }), []);
  });
});
