import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { BoardGroup, CooldownRow } from "./board";
import { DEFAULT_NOTICE_MINUTES, isWatched, parseNoticeMinutes, parseWatchedSpells, watchedEntries, watchedLabels, watchedOf } from "./watched";

// Cooldowns suivis : fonctions pures. Données fictives, aucune ne vient d'une partie réelle.

const MOONCLOTH = 18560;
const ARCANITE = 17187;
const TRUESILVER = 11480;

const row = (characterId: number, groupKey: string, spells: number[], expiresAt: string | null = null) =>
  ({ key: `${characterId}:${groupKey}`, characterId, groupKey, groupLabel: groupKey, spells, expiresAt, iconUrl: `/icon-${groupKey}` }) as CooldownRow;

const groups: BoardGroup[] = [
  {
    key: "g1",
    label: "Transmutation",
    skillLine: 171,
    durationSeconds: null,
    cycleSeconds: null,
    spells: [TRUESILVER, ARCANITE],
    recipes: [
      { spellId: TRUESILVER, label: "Barre de vrai-argent" },
      { spellId: ARCANITE, label: "Barre d'arcanite (recette)" },
    ],
  },
  { key: "g2", label: "Tamis à sel", skillLine: null, durationSeconds: null, cycleSeconds: null, spells: [-15846], recipes: [{ spellId: -15846, label: "Tamis à sel" }] },
];

describe("cooldowns suivis", () => {
  test("sorts cochés : entiers non nuls, sans doublon, triés ; objets sous un identifiant négatif", () => {
    assert.deepEqual(parseWatchedSpells(["18560", " 17187 ", "18560", "-15846", "0", "abc", "1.5", 42, "12345678901"]), [-15846, 17187, 18560]);
    assert.deepEqual(parseWatchedSpells([]), []);
  });

  test("délai du rappel : de 5 minutes à 24 heures, une heure par défaut", () => {
    assert.deepEqual(parseNoticeMinutes(""), { ok: true, value: DEFAULT_NOTICE_MINUTES });
    assert.deepEqual(parseNoticeMinutes("120"), { ok: true, value: 120 });
    for (const raw of ["4", "1441", "-30", "1h", "30.5"]) assert.equal(parseNoticeMinutes(raw).ok, false, raw);
  });

  test("une ligne est suivie dès que l'un des sorts du personnage l'est, pas pour un autre sort du même groupe", () => {
    const watched = new Set([MOONCLOTH, ARCANITE]);
    assert.equal(isWatched(row(1, "g1", [ARCANITE]), watched), true);
    // Même cooldown partagé, mais le personnage ne connaît que le vrai-argent.
    assert.equal(isWatched(row(2, "g1", [TRUESILVER]), watched), false);
    assert.equal(isWatched(row(3, "g2", [-15846]), watched), false);
  });

  test("libellés : la recette d'abord, un repli pour les cooldowns par défaut jamais relevés", () => {
    const labels = watchedLabels(groups);
    assert.equal(labels.get(ARCANITE), "Barre d'arcanite (recette)");
    assert.equal(labels.get(MOONCLOTH), "Étoffe lunaire");
    assert.equal(labels.get(-15846), "Tamis à sel");
  });

  test("un bloc par sort suivi, dans l'ordre de la liste, même vide", () => {
    const rows = [row(1, "g1", [ARCANITE]), row(2, "g1", [TRUESILVER]), row(3, "g1", [TRUESILVER, ARCANITE])];
    const entries = watchedEntries(rows, groups, [MOONCLOTH, ARCANITE, 99]);
    assert.deepEqual(
      entries.map((entry) => [entry.spellId, entry.label, entry.rows.map((candidate) => candidate.characterId)]),
      [
        [MOONCLOTH, "Étoffe lunaire", []],
        [ARCANITE, "Barre d'arcanite (recette)", [1, 3]],
        [99, "Sort 99", []],
      ],
    );
    assert.equal(entries[0].iconUrl, null);
    assert.equal(entries[1].iconUrl, "/icon-g1");
  });

  test("cooldowns suivis d'un personnage, nommés par le premier sort suivi", () => {
    const rows = [row(1, "g1", [TRUESILVER, ARCANITE]), row(1, "g2", [-15846]), row(2, "g1", [ARCANITE])];
    const labels = watchedLabels(groups);
    assert.deepEqual(
      watchedOf(rows, 1, [MOONCLOTH, ARCANITE], labels).map(({ row: match, label }) => [match.key, label]),
      [["1:g1", "Barre d'arcanite (recette)"]],
    );
    assert.deepEqual(watchedOf(rows, 1, [], labels), []);
  });
});
