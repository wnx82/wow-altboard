import type { GearSlotId } from "./guide";

// Niveau d'objet moyen d'un équipement, avec la règle du jeu (GetAverageItemLevel), pour qu'un set se
// compare au niveau que l'addon relève : seize places, quatorze d'armure et deux d'armes ; une place vide
// compte zéro ; des armes de mêlée et de l'arme à distance, seules les meilleures comptent ; une arme à deux
// mains, un arc, une arbalète ou un fusil comptent double. Règle retrouvée le 2027-01-01 sur les
// personnages relevés. Fonctions pures.

export type LeveledPiece = { slot: GearSlotId; level: number | null; inventoryType: number | null; subclass?: number | null };
/** unknown : pièces au niveau inconnu, laissées hors de la moyenne avec leur place. */
export type AverageLevel = { average: number | null; unknown: number };

const ARMOR_PLACES = 14;
const HAND_PLACES = 2;
const TWO_HAND = 17;
const BOW = 15;
const RANGED = 26;
const WAND = 19;
/** Places d'armure de chaque emplacement ; une pièce de trop (deux torses au choix) ne compte pas. */
const CAPACITY: Partial<Record<GearSlotId, number>> = { tete: 1, cou: 1, epaules: 1, dos: 1, torse: 1, poignets: 1, mains: 1, taille: 1, jambes: 1, pieds: 1, doigts: 2, bijoux: 2 };

export function averageItemLevel(pieces: readonly LeveledPiece[]): AverageLevel {
  let sum = 0;
  let places = ARMOR_PLACES + HAND_PLACES;
  let unknown = 0;
  let known = 0;
  const taken = new Map<GearSlotId, number>();
  for (const piece of pieces) {
    const used = taken.get(piece.slot) ?? 0;
    if (used >= (CAPACITY[piece.slot] ?? 0)) continue;
    taken.set(piece.slot, used + 1);
    if (piece.level === null) {
      unknown += 1;
      places -= 1;
      continue;
    }
    known += 1;
    sum += piece.level;
  }

  const hand = (slot: GearSlotId) => pieces.find((piece) => piece.slot === slot);
  const main = hand("arme");
  const ranged = hand("distance");
  // Une main gauche posée à côté d'une arme à deux mains (deux choix d'un guide) ne se porte pas.
  const off = main?.inventoryType === TWO_HAND ? undefined : hand("main-gauche");
  const melee = [main, off].filter((piece) => piece !== undefined);
  const unread = [...melee, ...(ranged ? [ranged] : [])].filter((piece) => piece.level === null).length;
  if (melee.some((piece) => piece.level === null) || (melee.length === 0 && unread > 0)) {
    // Arme au niveau inconnu : les deux places d'armes sortent de la moyenne.
    unknown += unread;
    places -= HAND_PLACES;
  } else {
    const meleeSum = melee.reduce((total, piece) => total + piece.level!, 0) * (main?.inventoryType === TWO_HAND ? 2 : 1);
    const twoHanded = ranged?.inventoryType === BOW || (ranged?.inventoryType === RANGED && ranged.subclass !== WAND);
    const rangedSum = (ranged?.level ?? 0) * (twoHanded ? 2 : 1);
    unknown += unread;
    known += melee.length + (ranged && ranged.level !== null ? 1 : 0);
    sum += Math.max(meleeSum, rangedSum);
  }
  return { average: known === 0 || places <= 0 ? null : sum / places, unknown };
}
