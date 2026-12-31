import { PLANNER_SLOTS } from "@/lib/dashboard/gear-planner";
import type { GearSlotId } from "./guide";
import type { BisStatus } from "./plan";

// Un set BiS posé sur la fiche d'équipement du jeu : armure à gauche et à droite, armes en bas, et
// l'état de chaque pièce. Sert aux trois vues de la page (listes, guide, vos objets). Fonctions pures.

/** worn : porté ; held : chez le personnage, à équiper ; transfer : chez un autre, à recevoir ; missing : à obtenir ; empty : aucun objet conseillé. */
export type SheetState = "worn" | "held" | "transfer" | "missing" | "empty";

export const STATE_LABELS: Readonly<Record<SheetState, string>> = {
  worn: "Porté",
  held: "À équiper",
  transfer: "À recevoir",
  missing: "À obtenir",
  empty: "Vide",
};

/** Un objet lié à un autre personnage ne peut pas venir : il reste à obtenir. */
export function sheetState(status: BisStatus | null): SheetState {
  switch (status?.kind) {
    case undefined:
      return "empty";
    case "equipped":
      return "worn";
    case "held":
    case "transfer":
      return status!.kind as "held" | "transfer";
    default:
      return "missing";
  }
}

export type SheetColumn = "left" | "right" | "weapons";
type Placed = { slot: GearSlotId; state: SheetState };

const ORDER = new Map(PLANNER_SLOTS.map((slot, index) => [slot.id, { index, column: slot.column }]));

/** Range les cases dans les colonnes du jeu, de haut en bas ; deux cases d'un même emplacement gardent leur ordre. */
export function layoutSheet<T extends Placed>(cells: readonly T[]): Record<SheetColumn, T[]> {
  const columns: Record<SheetColumn, T[]> = { left: [], right: [], weapons: [] };
  const rank = (cell: T) => ORDER.get(cell.slot)?.index ?? ORDER.size;
  for (const cell of [...cells].sort((a, b) => rank(a) - rank(b))) columns[ORDER.get(cell.slot)?.column ?? "weapons"].push(cell);
  return columns;
}

const COUNTED = ["worn", "held", "transfer", "missing"] as const;
export type SheetCount = { state: (typeof COUNTED)[number]; count: number };

/** Nombre de pièces par état, dans l'ordre de l'anneau ; une case vide ne compte pas. */
export const sheetCounts = (cells: readonly Placed[]): SheetCount[] => COUNTED.map((state) => ({ state, count: cells.filter((cell) => cell.state === state).length }));

/** Arcs de l'anneau d'avancement, en centièmes du tour ; un état sans pièce n'a pas d'arc. */
export function ringArcs(counts: readonly SheetCount[]): { state: SheetCount["state"]; start: number; length: number }[] {
  const total = counts.reduce((sum, { count }) => sum + count, 0);
  let done = 0;
  return counts.flatMap(({ state, count }) => {
    if (count === 0) return [];
    const start = (done / total) * 100;
    done += count;
    return [{ state, start, length: (count / total) * 100 }];
  });
}

/** Case ouverte à l'arrivée : ce qui se fait tout de suite (à équiper, puis à recevoir), sinon la première pièce à obtenir. */
export function firstToDo<T extends Placed>(cells: readonly T[]): T | null {
  for (const state of ["held", "transfer", "missing"] as const) {
    const cell = cells.find((candidate) => candidate.state === state);
    if (cell) return cell;
  }
  return cells[0] ?? null;
}
