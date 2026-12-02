import { readFileSync } from "node:fs";
import path from "node:path";
import type { SyncPayload } from "@/lib/sync/schema";

// Document de synchronisation des tests des métiers (tableau, production, statistiques) : celui de
// tests/fixtures/payloads/economy-account.json complété de recettes à cooldown, de prix sur cinq jours
// et d'un bloc Craft Tracker. Données fictives : aucune ne vient d'une partie réelle.
export const BASE: SyncPayload = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../../tests/fixtures/payloads/economy-account.json"), "utf8"));
export const NOW = new Date("2026-12-01T12:00:00Z");
export const FILE_AT = new Date(NOW.getTime() - 30 * 60_000);
export const HOUR = 3_600;
export const unix = (date: Date) => Math.floor(date.getTime() / 1000);
/** Jour d'Auctionator : jours écoulés depuis le 1er janvier 2020. */
export const AUCTION_DAY = Math.floor((NOW.getTime() - Date.UTC(2020, 0, 1)) / 86_400_000);
export const ELODIE = "Player-9999-00000001";
export const ZOE = "Player-9999-00000005";
export const AEGIR = "Player-9999-00000006";
export const NOEL = "Player-9999-00000008";

export function cooldownDocument(): SyncPayload {
  const payload = structuredClone(BASE);
  payload.agentVersion = "0.13.0";
  payload.generatedAt = NOW.toISOString();
  const account = payload.accounts[0];
  for (const character of account.characters) character.lastSeen = unix(NOW) - 3 * HOUR;
  const market = account.auctionator!.markets[0];
  market.contentHash = "f".repeat(64);
  const price = (key: string, copper: number) => market.items.push({ key, lastMin: copper, days: [0, 1, 2, 3, 4].map((ago) => [AUCTION_DAY - ago, copper, copper, 10]) });
  price("12360", 900_000); // Barre d'arcanite
  price("12359", 30_000); // Barre de thorium
  price("12363", 600_000); // Cristal des arcanes
  price("6037", 50_000); // Barre de vrai-argent
  price("3860", 15_000); // Barre de mithril
  const recipe = (spellId: number, outputItemId: number, reagents: [number, number][]) => ({
    spellId,
    skillLine: 171,
    outputItemId,
    outputQuantity: 1,
    cooldown: true,
    reagents: reagents.map(([itemId, quantity]) => ({ itemId, quantity })),
  });
  const recipes = account.recipes!;
  recipes.file = { ...recipes.file, hash: "e".repeat(64) };
  recipes.characters.find((entry) => entry.guid === ELODIE)!.recipes.push(recipe(17187, 12360, [[12359, 1], [12363, 1]]), recipe(11479, 3577, [[3575, 1]]));
  recipes.characters.push({ guid: ZOE, recipes: [recipe(11480, 6037, [[3860, 1]])] }, { guid: NOEL, recipes: [recipe(11479, 3577, [[3575, 1]])] });
  account.craftTracker = {
    file: { hash: "d".repeat(64), modifiedAt: FILE_AT.toISOString(), size: 900 },
    addonVersion: "2.0.0",
    characters: [
      { guid: ELODIE, cooldowns: [{ label: "Transmutation", spellId: 17187, expires: unix(NOW) - 2 * HOUR, icon: 136243 }] },
      { guid: ZOE, cooldowns: [{ label: "Transmutation", spellId: 11480, expires: unix(FILE_AT) + 23 * HOUR, icon: 136243 }] },
      // Craft Tracker 2.1.0 relève le tamis à sel comme objet.
      { guid: AEGIR, cooldowns: [{ label: "Tamis à sel", itemId: 15846, expires: unix(NOW) - 5 * HOUR }] },
    ],
  };
  return payload;
}
