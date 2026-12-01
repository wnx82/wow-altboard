import type { Database } from "@/db/client";
import type { CharacterListItem } from "@/lib/dashboard/queries";
import type { CraftEvaluation } from "@/lib/economy/craft";
import { itemLabel, loadEconomy, loadHoldings, type EconomyContext } from "@/lib/economy/load";
import { loadCooldownBoard, type CooldownBoard } from "./board";
import { DEFAULT_ENGINE_OPTIONS } from "./engine";
import {
  cheapestQuote,
  compareCooldownRecipes,
  planProduction,
  professionsToLevel,
  shoppingList,
  type CharacterPlan,
  type Holder,
  type LevelingEntry,
  type RecipeOption,
  type ShoppingList,
} from "./production";

// Données de la page Production : tableau des cooldowns, plan du jour, liste de courses, choix des
// recettes et métiers à monter, sur un seul marché (jamais de prix d'un autre serveur ou camp).

export type OtherCraft = { craft: CraftEvaluation; name: string; knownBy: string[] };

export type ProductionCenter = {
  board: CooldownBoard;
  economy: EconomyContext | null;
  plans: CharacterPlan[];
  shopping: ShoppingList;
  recipes: RecipeOption[];
  leveling: LevelingEntry[];
  /** Crafts rentables sans cooldown, faisables avec les stocks : la suite de la journée. */
  others: OtherCraft[];
  machinesOf: Map<number, string[]>;
};

const OTHER_CRAFTS = 10;

export async function loadProductionCenter(
  db: Database,
  characters: readonly CharacterListItem[],
  now: Date,
  marketId: number | null,
): Promise<ProductionCenter> {
  const [board, economy] = await Promise.all([
    loadCooldownBoard(db, characters, now, DEFAULT_ENGINE_OPTIONS, marketId),
    loadEconomy(db, { marketId: marketId ?? undefined, now }),
  ]);
  const byId = new Map(characters.map((character) => [character.id, character]));
  const reagentIds = [...new Set(board.rows.flatMap((row) => row.reagents.map((line) => line.itemId)))];
  const holdings = await loadHoldings(db, reagentIds.map(String));
  const holdersOf = (itemId: number): Holder[] =>
    (holdings.get(String(itemId)) ?? []).map((holding) => ({
      characterId: holding.characterId,
      name: holding.characterName,
      realm: byId.get(holding.characterId)?.realm ?? "",
      faction: byId.get(holding.characterId)?.faction ?? null,
      quantity: holding.quantity,
    }));
  const plans = planProduction(board.rows, now.getTime(), board.options.soonSeconds, holdersOf, (id) => byId.get(id)?.faction ?? null);
  const shopping = shoppingList(plans, (itemId) => {
    const key = String(itemId);
    return economy ? cheapestQuote(economy.vendor.get(key), economy.stats.get(key)?.marketValue ?? null) : null;
  });

  const cooldownSpells = new Set(board.groups.flatMap((group) => group.spells));
  const crafts = new Map((economy?.crafts ?? []).map((craft) => [craft.spellId, craft]));
  const recipes = compareCooldownRecipes(
    (economy?.recipes ?? [])
      .filter((recipe) => recipe.cooldown || cooldownSpells.has(recipe.spellId))
      .map((recipe) => {
        const craft = crafts.get(recipe.spellId);
        return {
          spellId: recipe.spellId,
          skillLine: recipe.skillLine,
          outputName: itemLabel(economy!.names, String(recipe.outputItemId)),
          outputQuantity: recipe.outputQuantity,
          cost: craft?.costMarket ?? null,
          net: craft?.outputNet ?? null,
          profit: craft?.profit ?? null,
          margin: craft?.margin ?? null,
          confidence: craft?.confidence ?? 0,
          knownBy: recipe.characters.map((character) => character.name),
        };
      }),
    board.groups,
  );

  const knownBy = new Map((economy?.recipes ?? []).map((recipe) => [recipe.spellId, recipe.characters.map((character) => character.name)]));
  const others = (economy?.crafts ?? [])
    .filter((craft) => craft.decision === "CRAFT" && craft.craftableFromStock > 0 && !cooldownSpells.has(craft.spellId))
    .sort((a, b) => (b.batchProfit ?? b.profit ?? 0) - (a.batchProfit ?? a.profit ?? 0))
    .slice(0, OTHER_CRAFTS)
    .map((craft) => ({ craft, name: itemLabel(economy!.names, craft.outputKey), knownBy: knownBy.get(craft.spellId) ?? [] }));

  return {
    board,
    economy,
    plans,
    shopping,
    recipes,
    leveling: professionsToLevel(characters.filter((character) => !character.hidden)),
    others,
    machinesOf: new Map(characters.map((character) => [character.id, character.machines.map((machine) => machine.label)])),
  };
}
