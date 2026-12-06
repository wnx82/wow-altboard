// Données de jeu des commissions d'artisan (Craftsman's Writs) de WoW Forever : voir data.ts, généré
// par tools/make-writs-data.mjs.

/** Rang d'une commission : compagnon, expert, artisan. */
export type WritTier = "journeyman" | "expert" | "artisan";

export type WritProfession = "alchemy" | "blacksmithing" | "engineering" | "leatherworking" | "tailoring";

export type WritData = {
  /** Objet « Commission d'artisan : … », qui lance la quête. */
  id: number;
  /** Quête journalière lancée par la commission. */
  quest: number;
  tier: WritTier;
  /** Métiers qui fabriquent l'objet demandé (un seul, rarement deux). */
  professions: readonly WritProfession[];
  /** Objet à livrer, et combien. */
  item: number;
  count: number;
  /** Clé de TURN_INS ; null tant que le lieu de remise n'est pas connu (marqueur de quête en jeu). */
  turnIn: string | null;
};

export type TurnInData = {
  name: string;
  /** uiMapID de la zone, nommée par ZONE_NAMES. */
  zone: number;
  x: number;
  y: number;
  /** Objet au sol plutôt qu'un PNJ. */
  object?: true;
};

export type CrateData = {
  id: number;
  /** 1 apprenti, 2 compagnon, 3 expert, 4 artisan. */
  level: 1 | 2 | 3 | 4;
  /** Matériaux fabriqués (tissus, lingots, pièces) : deux fois plus de faveur et d'argent. */
  crafted: boolean;
  /** Une seule de ces livraisons remplit la caisse : [objet, quantité]. */
  bundles: readonly (readonly [itemId: number, count: number])[];
};
