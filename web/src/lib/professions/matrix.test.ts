import assert from "node:assert/strict";
import { test } from "node:test";
import type { BoardGroup, CooldownRow } from "./board";
import { buildMatrix } from "./matrix";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const groups: BoardGroup[] = [
  { key: "g1", label: "Transmutation", skillLine: 171, durationSeconds: null, cycleSeconds: null, spells: [17187], recipes: [{ spellId: 17187, label: "Transmutation" }] },
  { key: "g2", label: "Étoffe lunaire", skillLine: 197, durationSeconds: null, cycleSeconds: null, spells: [18560], recipes: [{ spellId: 18560, label: "Étoffe lunaire" }] },
  { key: "g3", label: "Tamis à sel", skillLine: null, durationSeconds: null, cycleSeconds: null, spells: [-15846], recipes: [{ spellId: -15846, label: "Tamis à sel" }] },
  { key: "g4", label: "Forge lointaine", skillLine: 164, durationSeconds: null, cycleSeconds: null, spells: [1], recipes: [{ spellId: 1, label: "Forge lointaine" }] },
];
const row = (characterId: number, groupKey: string, expiresAt: string | null, settled: CooldownRow["settled"] = "ready") =>
  ({ characterId, groupKey, expiresAt, settled }) as CooldownRow;

test("matrice : état relevé, recette non apprise seulement avec un relevé des recettes, sinon vide", () => {
  const characters = [
    { id: 1, name: "Élodie", professions: [{ skillLine: 171 }, { skillLine: 197 }] },
    { id: 2, name: "Zoé", professions: [{ skillLine: 171 }] },
    { id: 3, name: "Noël", professions: [{ skillLine: 171 }] },
    { id: 4, name: "Sans métier", professions: [] },
  ];
  const rows = [row(1, "g1", new Date(NOW - 1000).toISOString()), row(1, "g3", new Date(NOW + 7_200_000).toISOString())];
  const recipeSkills = new Map([[2, new Set([171])]]);
  const matrix = buildMatrix(characters, rows, groups, recipeSkills, NOW, 3_600);
  // Forge (164) : aucun personnage ne la pratique, aucun relevé : pas de colonne.
  assert.deepEqual(matrix.columns.map((column) => column.label), ["Transmutation", "Étoffe lunaire", "Tamis à sel"]);
  assert.deepEqual(
    matrix.lines.map((line) => [line.character.name, line.cells.map((cell) => cell?.state ?? null)]),
    [
      ["Élodie", ["ready", null, "cooldown"]],
      ["Zoé", ["not-learned", null, null]],
      ["Noël", [null, null, null]],
    ],
  );
});
