import { and, eq, isNotNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as t from "@/db/schema";
import type { BoardGroup, CooldownRow } from "./board";
import type { CooldownState } from "./engine";
import { stateOf } from "./view";

// Matrice des métiers : tous les personnages, leurs rangs, et l'état de chaque cooldown partagé.
// « Recette non apprise » seulement quand les recettes du métier ont été relevées pour ce personnage
// (NaowhForever) et qu'aucune n'est de ce cooldown : sans relevé, la case reste vide.

export type MatrixCell = { state: CooldownState; expiresAt: string | null } | null;

export type MatrixColumn = Pick<BoardGroup, "key" | "label" | "skillLine">;

type Learner = { id: number; professions: { skillLine: number }[] };

export function buildMatrix<C extends Learner>(
  characters: readonly C[],
  rows: readonly CooldownRow[],
  groups: readonly BoardGroup[],
  recipeSkills: ReadonlyMap<number, ReadonlySet<number>>,
  nowMs: number,
  soonSeconds: number,
): { columns: MatrixColumn[]; lines: { character: C; cells: MatrixCell[] }[] } {
  const byCell = new Map(rows.map((row) => [`${row.characterId}:${row.groupKey}`, row]));
  // Colonnes : les cooldowns relevés chez au moins un personnage, puis ceux d'un métier pratiqué.
  const practised = new Set(characters.flatMap((character) => character.professions.map((profession) => profession.skillLine)));
  const columns = groups
    .filter((group) => rows.some((row) => row.groupKey === group.key) || (group.skillLine !== null && practised.has(group.skillLine)))
    .sort((a, b) => (a.skillLine ?? Infinity) - (b.skillLine ?? Infinity) || collator.compare(a.label, b.label))
    .map(({ key, label, skillLine }) => ({ key, label, skillLine }));
  const lines = characters
    .filter((character) => character.professions.length > 0 || rows.some((row) => row.characterId === character.id))
    .map((character) => ({
      character,
      cells: columns.map((column): MatrixCell => {
        const row = byCell.get(`${character.id}:${column.key}`);
        if (row) return { state: stateOf(row, nowMs, soonSeconds), expiresAt: row.expiresAt };
        const hasProfession = column.skillLine !== null && character.professions.some((profession) => profession.skillLine === column.skillLine);
        if (hasProfession && recipeSkills.get(character.id)?.has(column.skillLine!)) return { state: "not-learned", expiresAt: null };
        return null;
      }),
    }));
  return { columns, lines };
}

const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

/** Métiers dont les recettes ont été relevées, par personnage. */
export async function loadRecipeSkills(db: Database): Promise<Map<number, Set<number>>> {
  const rows = await db
    .selectDistinct({ characterId: t.characterRecipes.characterId, skillLine: t.recipes.skillLine })
    .from(t.characterRecipes)
    .innerJoin(t.recipes, eq(t.recipes.spellId, t.characterRecipes.spellId))
    .where(and(isNotNull(t.recipes.skillLine)));
  const skills = new Map<number, Set<number>>();
  for (const row of rows) {
    if (row.skillLine === null) continue;
    skills.set(row.characterId, (skills.get(row.characterId) ?? new Set()).add(row.skillLine));
  }
  return skills;
}
