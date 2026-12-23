import type { BoardGroup, CooldownRow } from "./board";
import { profitPerDay } from "./engine";
import { stateOf } from "./view";

// Centre de production : qui connecter, quoi lancer, quoi récupérer ou acheter. Fonctions pures,
// sans base de données : la page leur passe les lignes du tableau des cooldowns, les stocks et les prix.

/** Recharge terminée : disponible, disponibilité estimée ou probable, ou disponible sans les composants. */
export const ACTIONABLE = new Set(["ready", "estimated", "likely", "missing"]);

export type Holder = { characterId: number; name: string; realm: string; faction: string | null; quantity: number };

export type Transfer = { itemId: number; name: string; quantity: number; fromCharacterId: number; fromName: string };
export type Purchase = { itemId: number; name: string; quantity: number };

export type ProductionAction = {
  row: CooldownRow;
  state: string;
  /** Composants pris dans les sacs ou la banque de l'artisan. */
  own: { itemId: number; name: string; quantity: number }[];
  /** À envoyer par la poste depuis un autre personnage du même royaume et du même camp. */
  transfers: Transfer[];
  /** À acheter : ni l'artisan ni ses voisins n'en ont assez. */
  purchases: Purchase[];
  /** Aucune recette connue pour ce cooldown : composants inconnus. */
  unknownRecipe: boolean;
};

export type CharacterPlan = {
  characterId: number;
  characterName: string;
  characterClass: string | null;
  accountLabel: string;
  realm: string;
  actions: ProductionAction[];
  /** Somme des bénéfices connus des cooldowns disponibles. */
  profit: number | null;
  /** Lignes sans bénéfice calculable (prix ou recette inconnus). */
  unpriced: number;
};

/**
 * Plan du jour : les personnages dont un cooldown est terminé, le plus rentable d'abord, et pour
 * chaque cooldown les composants à prendre sur place, à recevoir d'un autre personnage ou à acheter.
 * Les stocks sont réservés au fil du plan : deux cooldowns ne comptent jamais le même composant.
 */
export function planProduction(
  rows: readonly CooldownRow[],
  nowMs: number,
  soonSeconds: number,
  holdersOf: (itemId: number) => readonly Holder[],
  factionOf: (characterId: number) => string | null,
): CharacterPlan[] {
  const actionable = rows
    .map((row) => ({ row, state: stateOf(row, nowMs, soonSeconds) }))
    .filter((entry) => ACTIONABLE.has(entry.state));

  // Personnages : bénéfice disponible décroissant, puis nombre de cooldowns, puis nom.
  const byCharacter = new Map<number, typeof actionable>();
  for (const entry of actionable) byCharacter.set(entry.row.characterId, [...(byCharacter.get(entry.row.characterId) ?? []), entry]);
  const profitOf = (entries: typeof actionable) =>
    entries.reduce<number | null>((total, { row }) => (row.profitCopper === null ? total : (total ?? 0) + Math.max(0, row.profitCopper)), null);
  const order = [...byCharacter.entries()].sort(
    ([, a], [, b]) => (profitOf(b) ?? -1) - (profitOf(a) ?? -1) || b.length - a.length || collator.compare(a[0].row.characterName, b[0].row.characterName),
  );

  // Stocks restants, réservés au fil du plan : « personnage:objet » → quantité.
  const remaining = new Map<string, number>();
  const left = (holder: Holder, itemId: number) => remaining.get(`${holder.characterId}:${itemId}`) ?? holder.quantity;
  const take = (holder: Holder, itemId: number, quantity: number) => remaining.set(`${holder.characterId}:${itemId}`, left(holder, itemId) - quantity);

  return order.map(([characterId, entries]) => {
    const first = entries[0].row;
    const faction = factionOf(characterId);
    const actions = [...entries]
      .sort((a, b) => (b.row.profitCopper ?? -Infinity) - (a.row.profitCopper ?? -Infinity) || collator.compare(a.row.groupLabel, b.row.groupLabel))
      .map(({ row, state }): ProductionAction => {
        const action: ProductionAction = { row, state, own: [], transfers: [], purchases: [], unknownRecipe: row.reagents.length === 0 && row.outputItemId === null };
        for (const line of row.reagents) {
          let need = line.need;
          const holders = holdersOf(line.itemId);
          const self = holders.find((holder) => holder.characterId === characterId);
          if (self) {
            const quantity = Math.min(need, Math.max(0, left(self, line.itemId)));
            if (quantity > 0) {
              take(self, line.itemId, quantity);
              action.own.push({ itemId: line.itemId, name: line.name, quantity });
              need -= quantity;
            }
          }
          // La poste ne passe ni d'un royaume à l'autre ni d'un camp à l'autre.
          const neighbours = holders
            .filter((holder) => holder.characterId !== characterId && holder.realm === row.realm && sameFaction(holder.faction, faction))
            .sort((a, b) => left(b, line.itemId) - left(a, line.itemId) || collator.compare(a.name, b.name));
          for (const holder of neighbours) {
            if (need <= 0) break;
            const quantity = Math.min(need, Math.max(0, left(holder, line.itemId)));
            if (quantity <= 0) continue;
            take(holder, line.itemId, quantity);
            action.transfers.push({ itemId: line.itemId, name: line.name, quantity, fromCharacterId: holder.characterId, fromName: holder.name });
            need -= quantity;
          }
          if (need > 0) action.purchases.push({ itemId: line.itemId, name: line.name, quantity: need });
        }
        return action;
      });
    return {
      characterId,
      characterName: first.characterName,
      characterClass: first.characterClass,
      accountLabel: first.accountLabel,
      realm: first.realm,
      actions,
      profit: profitOf(entries),
      unpriced: entries.filter(({ row }) => row.profitCopper === null).length,
    };
  });
}

/** Camp inconnu d'un côté : la poste est supposée possible, le joueur en juge. */
const sameFaction = (a: string | null, b: string | null) => a === null || b === null || a === b;

const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

export type PriceQuote = { unit: number; source: "marchand" | "hôtel des ventes" };

export type ShoppingLine = { itemId: number; name: string; quantity: number; unit: number | null; source: PriceQuote["source"] | null; total: number | null; for: string[] };

export type ShoppingList = { lines: ShoppingLine[]; total: number; unpriced: number };

/** Liste de courses consolidée : les achats du plan, objet par objet, au prix connu le moins cher. */
export function shoppingList(plans: readonly CharacterPlan[], priceOf: (itemId: number) => PriceQuote | null): ShoppingList {
  const lines = new Map<number, ShoppingLine>();
  for (const plan of plans) {
    for (const action of plan.actions) {
      for (const purchase of action.purchases) {
        const line = lines.get(purchase.itemId) ?? { itemId: purchase.itemId, name: purchase.name, quantity: 0, unit: null, source: null, total: null, for: [] };
        line.quantity += purchase.quantity;
        if (!line.for.includes(plan.characterName)) line.for.push(plan.characterName);
        lines.set(purchase.itemId, line);
      }
    }
  }
  let total = 0;
  let unpriced = 0;
  for (const line of lines.values()) {
    const quote = priceOf(line.itemId);
    if (!quote) {
      unpriced++;
      continue;
    }
    line.unit = quote.unit;
    line.source = quote.source;
    line.total = Math.round(quote.unit * line.quantity);
    total += line.total;
  }
  return { lines: [...lines.values()].sort((a, b) => (b.total ?? -1) - (a.total ?? -1) || collator.compare(a.name, b.name)), total, unpriced };
}

/** Prix d'achat : celui du marchand quand il ne dépasse pas celui de l'hôtel des ventes. */
export function cheapestQuote(vendor: number | undefined, market: number | null | undefined): PriceQuote | null {
  if (vendor !== undefined && (market === null || market === undefined || vendor <= market)) return { unit: vendor, source: "marchand" };
  if (market !== null && market !== undefined) return { unit: market, source: "hôtel des ventes" };
  return null;
}

export type RecipeOption = {
  spellId: number;
  skillLine: number | null;
  groupKey: string | null;
  groupLabel: string | null;
  outputName: string;
  outputQuantity: number;
  cost: number | null;
  net: number | null;
  profit: number | null;
  margin: number | null;
  confidence: number;
  cycleSeconds: number | null;
  perDay: number | null;
  perWeek: number | null;
  perMonth: number | null;
  knownBy: string[];
  /** Meilleur bénéfice de son cooldown partagé : la recette à lancer. */
  best: boolean;
};

export type RecipeInput = Omit<RecipeOption, "groupKey" | "groupLabel" | "cycleSeconds" | "perDay" | "perWeek" | "perMonth" | "best">;

/**
 * Recettes à cooldown, rangées par cooldown partagé : par groupe, la plus rentable marquée « best »
 * et en tête. Rentabilité par jour, semaine et mois au cycle observé du groupe ; vide sans cycle.
 */
export function compareCooldownRecipes(recipes: readonly RecipeInput[], groups: readonly BoardGroup[]): RecipeOption[] {
  const groupOf = new Map<number, BoardGroup>();
  for (const group of groups) for (const spellId of group.spells) groupOf.set(spellId, group);
  const options = recipes.map((recipe): RecipeOption => {
    const group = groupOf.get(recipe.spellId);
    // Un pseudo-groupe (« s<sort> ») n'est pas un cooldown partagé connu : la recette reste seule.
    const shared = group && group.key.startsWith("g") ? group : null;
    const cycle = shared?.cycleSeconds ?? null;
    const perDay = profitPerDay(recipe.profit, cycle);
    return {
      ...recipe,
      groupKey: shared?.key ?? null,
      groupLabel: shared?.label ?? null,
      cycleSeconds: cycle,
      perDay,
      perWeek: perDay === null ? null : perDay * 7,
      perMonth: perDay === null ? null : perDay * 30,
      best: false,
    };
  });
  const byGroup = new Map<string, RecipeOption[]>();
  for (const option of options) {
    const key = option.groupKey ?? `s${option.spellId}`;
    byGroup.set(key, [...(byGroup.get(key) ?? []), option]);
  }
  for (const members of byGroup.values()) {
    const best = members.filter((member) => member.profit !== null).sort((a, b) => b.profit! - a.profit!)[0];
    if (best && best.profit! > 0) best.best = true;
  }
  return [...byGroup.values()]
    .map((members) => members.sort((a, b) => Number(b.best) - Number(a.best) || (b.profit ?? -Infinity) - (a.profit ?? -Infinity) || collator.compare(a.outputName, b.outputName)))
    .sort((a, b) => collator.compare(a[0].groupLabel ?? a[0].outputName, b[0].groupLabel ?? b[0].outputName))
    .flat();
}

export type LevelingEntry = {
  characterId: number;
  characterName: string;
  characterClass: string | null;
  accountLabel: string;
  skillLine: number;
  professionName: string;
  rank: number;
  maxRank: number | null;
  /** Rang le plus haut que le jeu ait donné pour ce métier, tous personnages confondus. */
  cap: number;
  /** Rang du palier atteint : il faut un maître de métier pour continuer. */
  needsTrainer: boolean;
};

type Learner = {
  id: number;
  name: string;
  class: string | null;
  account: { label: string };
  professions: { skillLine: number; name: string; rank: number | null; maxRank: number | null; isPrimary: boolean }[];
};

/**
 * Métiers à monter : rang sous le plafond observé du métier (le plus haut rang maximal que le jeu a
 * donné à l'un des personnages), jamais un plafond codé en dur. Les plus en retard d'abord.
 */
export function professionsToLevel(characters: readonly Learner[]): LevelingEntry[] {
  const caps = new Map<number, number>();
  for (const character of characters)
    for (const profession of character.professions) {
      const top = Math.max(profession.maxRank ?? 0, profession.rank ?? 0);
      caps.set(profession.skillLine, Math.max(caps.get(profession.skillLine) ?? 0, top));
    }
  const entries: LevelingEntry[] = [];
  for (const character of characters)
    for (const profession of character.professions) {
      const cap = caps.get(profession.skillLine) ?? 0;
      if (profession.rank === null || cap === 0 || profession.rank >= cap) continue;
      entries.push({
        characterId: character.id,
        characterName: character.name,
        characterClass: character.class,
        accountLabel: character.account.label,
        skillLine: profession.skillLine,
        professionName: profession.name,
        rank: profession.rank,
        maxRank: profession.maxRank,
        cap,
        needsTrainer: profession.maxRank !== null && profession.rank >= profession.maxRank,
      });
    }
  return entries.sort((a, b) => b.cap - b.rank - (a.cap - a.rank) || collator.compare(a.professionName, b.professionName) || collator.compare(a.characterName, b.characterName));
}
