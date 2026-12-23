import { eq, gt, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as t from "@/db/schema";
import type { CharacterListItem } from "@/lib/dashboard/queries";
import { DEFAULT_CRAFT_OPTIONS, evaluateRecipe, type CraftEvaluation } from "@/lib/economy/craft";
import { loadItemNames } from "@/lib/economy/item-names";
import { itemLabel, loadEconomy, loadHoldings, type EconomyContext } from "@/lib/economy/load";
import { itemIconUrl } from "@/lib/wow/icons";
import {
  chooseRecipe,
  DEFAULT_ENGINE_OPTIONS,
  observedCycles,
  profitPerDay,
  projectedUses,
  reagentStatus,
  settledState,
  type CooldownState,
  type EngineOptions,
} from "./engine";

// Tableau des cooldowns de métier : une ligne par personnage et par cooldown partagé (jamais une par
// recette), lue en nombre fixe de requêtes. Les prix viennent du moteur économique, sur le marché
// par défaut des pages de l'économie ; sans prix, les colonnes de valeur restent vides.

export type ReagentLine = { itemId: number; name: string; need: number; have: number };

export type CooldownRow = {
  key: string;
  characterId: number;
  characterName: string;
  characterClass: string | null;
  accountId: number;
  accountLabel: string;
  realm: string;
  /** Groupe Craft Tracker, ou « s<sort> » pour une recette à cooldown jamais relevée. */
  groupKey: string;
  groupLabel: string;
  skillLine: number | null;
  professionName: string | null;
  professionRank: number | null;
  professionMax: number | null;
  /** Recette conseillée pour ce cooldown, sinon dernier sort relevé ; null pour un cooldown d'objet. */
  spellId: number | null;
  outputItemId: number | null;
  outputName: string | null;
  outputQuantity: number | null;
  iconUrl: string;
  /** Fin de la recharge (ISO), null si jamais relevée. */
  expiresAt: string | null;
  /** Écriture du fichier Craft Tracker qui l'a donnée. */
  observedAt: string | null;
  /** État une fois la recharge terminée ; le navigateur en déduit l'état courant. */
  settled: CooldownState;
  /** Durée apprise : un minimum (fin de recharge moins heure du fichier), jamais la vraie durée. */
  durationSeconds: number | null;
  /** Plus court intervalle observé entre deux utilisations : base du bénéfice par jour. */
  cycleSeconds: number | null;
  reagents: ReagentLine[];
  costCopper: number | null;
  saleCopper: number | null;
  profitCopper: number | null;
  profitPerDayCopper: number | null;
  /** Autres recettes connues du personnage pour ce même cooldown. */
  alternatives: number;
  /** Sorts du groupe que le personnage a lancés ou connaît ; un cooldown d'objet sous l'opposé de l'objet. */
  spells: number[];
};

export type CooldownBoard = {
  rows: CooldownRow[];
  /** Dernier fichier Craft Tracker reçu, tous comptes confondus (ISO). */
  trackerSeenAt: string | null;
  /** Comptes dont au moins un fichier Craft Tracker est arrivé. */
  trackedAccounts: number;
  craftableNow: number | null;
  profit7: number | null;
  profit30: number | null;
  market: { label: string; lastDay: string | null } | null;
  /** Cooldowns partagés connus : groupes de Craft Tracker et recettes à cooldown jamais vues (« s<sort> »). */
  groups: BoardGroup[];
  options: EngineOptions;
};

export type BoardGroup = {
  key: string;
  label: string;
  skillLine: number | null;
  /** Durée apprise : un minimum. */
  durationSeconds: number | null;
  /** Plus court intervalle observé entre deux utilisations d'un même personnage. */
  cycleSeconds: number | null;
  spells: number[];
  /** Nom de chaque sort du groupe : l'objet produit par sa recette, sinon le libellé du cooldown. */
  recipes: { spellId: number; label: string }[];
};

type GroupInfo = { key: string; label: string; durationSeconds: number | null; spells: number[]; icon: number | null };
type RecipeInfo = { spellId: number; skillLine: number | null; outputItemId: number; outputQuantity: number; reagents: { itemId: number; quantity: number }[] };

const DAY = 86_400;
const USE_HISTORY_DAYS = 180;

export async function loadCooldownBoard(
  db: Database,
  characters: readonly CharacterListItem[],
  now: Date,
  options: EngineOptions = DEFAULT_ENGINE_OPTIONS,
  /** Marché des prix ; null : celui des pages de l'économie par défaut. */
  marketId: number | null = null,
): Promise<CooldownBoard> {
  const [spellRows, stateRows, trackerRows, recipeRows, useRows, trackedRows] = await Promise.all([
    db
      .select({
        spellId: t.cooldownSpells.spellId,
        icon: t.cooldownSpells.icon,
        groupId: t.cooldownGroups.id,
        label: t.cooldownGroups.label,
        durationSeconds: t.cooldownGroups.durationSeconds,
      })
      .from(t.cooldownSpells)
      .innerJoin(t.cooldownGroups, eq(t.cooldownGroups.id, t.cooldownSpells.groupId)),
    db
      .select({ characterId: t.characterCooldowns.characterId, spellId: t.characterCooldowns.spellId, expiresAt: t.characterCooldowns.expiresAt, observedAt: t.characterCooldowns.observedAt })
      .from(t.characterCooldowns),
    db
      .select({ accountId: t.cooldownImports.accountId, seenAt: sql<Date>`max(${t.cooldownImports.fileModifiedAt})` })
      .from(t.cooldownImports)
      .groupBy(t.cooldownImports.accountId),
    // Recettes à cooldown : signalées par NaowhForever, ou dont le sort a été vu en recharge.
    db
      .select({ spellId: t.recipes.spellId, skillLine: t.recipes.skillLine, outputItemId: t.recipes.outputItemId, outputQuantity: t.recipes.outputQuantity })
      .from(t.recipes)
      .where(or(eq(t.recipes.cooldown, true), inArray(t.recipes.spellId, db.select({ spellId: t.cooldownSpells.spellId }).from(t.cooldownSpells)))),
    // Utilisations des six derniers mois : de quoi mesurer le cycle de chaque cooldown.
    db
      .select({ characterId: t.cooldownUses.characterId, groupId: t.cooldownSpells.groupId, expiresAt: t.cooldownUses.expiresAt })
      .from(t.cooldownUses)
      .innerJoin(t.cooldownSpells, eq(t.cooldownSpells.spellId, t.cooldownUses.spellId))
      .where(gt(t.cooldownUses.expiresAt, new Date(now.getTime() - USE_HISTORY_DAYS * DAY * 1000))),
    db.select({ id: t.characters.id }).from(t.characters).where(isNotNull(t.characters.craftTrackerAt)),
  ]);
  // Suivis par Craft Tracker : cités par un fichier, ou avec un cooldown déjà relevé.
  const tracked = new Set([...trackedRows.map((row) => row.id), ...stateRows.map((row) => row.characterId)]);
  const cycles = observedCycles(useRows.map((row) => ({ groupKey: `g${row.groupId}`, characterId: row.characterId, expiresAt: row.expiresAt })));

  const recipeSpells = recipeRows.map((row) => row.spellId);
  const [reagentRows, knownRows] = await Promise.all([
    recipeSpells.length === 0 ? [] : db.select().from(t.recipeReagents).where(inArray(t.recipeReagents.spellId, recipeSpells)),
    recipeSpells.length === 0
      ? []
      : db.select({ characterId: t.characterRecipes.characterId, spellId: t.characterRecipes.spellId }).from(t.characterRecipes).where(inArray(t.characterRecipes.spellId, recipeSpells)),
  ]);

  // Groupes, et pseudo-groupes d'une recette à cooldown que Craft Tracker n'a jamais vue en recharge.
  const groups = new Map<string, GroupInfo>();
  const groupOfSpell = new Map<number, string>();
  for (const row of spellRows) {
    const key = `g${row.groupId}`;
    const group = groups.get(key) ?? { key, label: row.label, durationSeconds: row.durationSeconds, spells: [], icon: null };
    group.spells.push(row.spellId);
    group.icon ??= row.icon;
    groups.set(key, group);
    groupOfSpell.set(row.spellId, key);
  }
  const recipes = new Map<number, RecipeInfo>(recipeRows.map((row) => [row.spellId, { ...row, reagents: [] }]));
  for (const row of reagentRows) recipes.get(row.spellId)?.reagents.push({ itemId: row.itemId, quantity: row.quantity });
  for (const recipe of recipes.values()) {
    if (groupOfSpell.has(recipe.spellId)) continue;
    const key = `s${recipe.spellId}`;
    groups.set(key, { key, label: "", durationSeconds: null, spells: [recipe.spellId], icon: null });
    groupOfSpell.set(recipe.spellId, key);
  }

  // Cellules (personnage, groupe) : relevées par Craft Tracker, ou recette à cooldown connue.
  const byCharacter = new Map(characters.map((character) => [character.id, character]));
  type Cell = { characterId: number; groupKey: string; expiresAt: Date | null; observedAt: Date | null; lastSpell: number | null; known: Set<number> };
  const cells = new Map<string, Cell>();
  const cellOf = (characterId: number, groupKey: string) => {
    const key = `${characterId}:${groupKey}`;
    let cell = cells.get(key);
    if (!cell) {
      cell = { characterId, groupKey, expiresAt: null, observedAt: null, lastSpell: null, known: new Set() };
      cells.set(key, cell);
    }
    return cell;
  };
  for (const row of stateRows) {
    const groupKey = groupOfSpell.get(row.spellId);
    if (!groupKey || !byCharacter.has(row.characterId)) continue;
    const cell = cellOf(row.characterId, groupKey);
    if (cell.expiresAt === null || row.expiresAt > cell.expiresAt) {
      cell.expiresAt = row.expiresAt;
      cell.observedAt = row.observedAt;
      cell.lastSpell = row.spellId;
    }
  }
  for (const row of knownRows) {
    const groupKey = groupOfSpell.get(row.spellId);
    if (!groupKey || !byCharacter.has(row.characterId)) continue;
    cellOf(row.characterId, groupKey).known.add(row.spellId);
  }

  // Métiers où une recharge du personnage est relevée. Les transmutations partagent la leur, et Craft
  // Tracker n'en garde qu'une : une autre recette du même métier, jamais vue, peut être en recharge avec
  // elle. Son état reste inconnu, jamais « probablement disponible ».
  const recordedLines = new Set<string>();
  for (const cell of cells.values()) {
    if (cell.expiresAt === null) continue;
    for (const spellId of groups.get(cell.groupKey)!.spells) recordedLines.add(`${cell.characterId}:${recipes.get(spellId)?.skillLine ?? null}`);
  }

  const reagentKeys = [...new Set([...recipes.values()].flatMap((recipe) => recipe.reagents.map((reagent) => String(reagent.itemId))))];
  const outputKeys = [...recipes.values()].map((recipe) => String(recipe.outputItemId));
  const groupIcons = [...new Set([...groups.values()].map((group) => group.icon).filter((icon): icon is number => icon !== null))];
  const [holdings, names, iconRows, economy] = await Promise.all([
    loadHoldings(db, reagentKeys),
    loadItemNames(db, [...reagentKeys, ...outputKeys]),
    groupIcons.length === 0 ? [] : db.select({ fileId: t.iconFiles.fileId, name: t.iconFiles.name }).from(t.iconFiles).where(inArray(t.iconFiles.fileId, groupIcons)),
    cells.size === 0 && marketId === null ? null : loadEconomy(db, { marketId: marketId ?? undefined, now }),
  ]);
  const iconNames = new Map(iconRows.map((row) => [row.fileId, row.name]));
  const trackerSeen = new Map(trackerRows.map((row) => [row.accountId, new Date(row.seenAt)]));
  const evaluations = new Map<number, CraftEvaluation | null>();
  const evaluate = (recipe: RecipeInfo) => {
    if (!evaluations.has(recipe.spellId)) evaluations.set(recipe.spellId, economy ? evaluateWith(economy, recipe) : null);
    return evaluations.get(recipe.spellId)!;
  };
  const stockOf = (characterId: number) => (itemId: number) =>
    holdings.get(String(itemId))?.find((holding) => holding.characterId === characterId)?.quantity ?? 0;

  const rows: CooldownRow[] = [];
  for (const cell of cells.values()) {
    const character = byCharacter.get(cell.characterId)!;
    const group = groups.get(cell.groupKey)!;
    // La dernière recette utilisée d'abord, puis celles que le personnage connaît, par sort.
    const candidates = [
      ...(cell.lastSpell !== null ? [cell.lastSpell] : []),
      ...[...cell.known].filter((spellId) => spellId !== cell.lastSpell).sort((a, b) => a - b),
    ]
      .map((spellId) => recipes.get(spellId))
      .filter((recipe): recipe is RecipeInfo => recipe !== undefined);
    const choices = candidates.map((recipe) => {
      const evaluation = evaluate(recipe);
      return { recipe, evaluation, profit: evaluation?.profit ?? null, craftable: reagentStatus(recipe.reagents, stockOf(cell.characterId)).status === "ok" };
    });
    const choice = chooseRecipe(choices);
    const reagents = reagentStatus(choice?.recipe.reagents ?? null, stockOf(cell.characterId));
    const skillLine = choice?.recipe.skillLine ?? group.spells.map((spellId) => recipes.get(spellId)?.skillLine ?? null).find((line) => line !== null) ?? null;
    const profession = skillLine === null ? undefined : character.professions.find((entry) => entry.skillLine === skillLine);
    const outputKey = choice ? String(choice.recipe.outputItemId) : null;
    const outputName = outputKey ? itemLabel(names, outputKey) : null;
    const iconName = (group.icon !== null ? iconNames.get(group.icon) : undefined) ?? (outputKey ? names.get(outputKey)?.icon : null) ?? null;
    const profit = choice?.profit ?? null;

    rows.push({
      key: `${cell.characterId}:${cell.groupKey}`,
      characterId: character.id,
      characterName: character.name,
      characterClass: character.class,
      accountId: character.account.id,
      accountLabel: character.account.label,
      realm: character.realm,
      groupKey: cell.groupKey,
      groupLabel: group.label || outputName || `Sort ${group.spells[0]}`,
      skillLine,
      // Nom du métier : celui du personnage, sinon celui du catalogue (métier oublié ou non relevé).
      professionName: profession?.name ?? (skillLine === null ? null : (economy?.professions.get(skillLine) ?? null)),
      professionRank: profession?.rank ?? null,
      professionMax: profession?.maxRank ?? null,
      // Un cooldown d'objet (identifiant négatif, le tamis à sel) n'a pas de sort.
      spellId: choice?.recipe.spellId ?? (cell.lastSpell !== null && cell.lastSpell > 0 ? cell.lastSpell : null),
      outputItemId: choice?.recipe.outputItemId ?? null,
      outputName,
      outputQuantity: choice?.recipe.outputQuantity ?? null,
      iconUrl: itemIconUrl(iconName),
      expiresAt: cell.expiresAt?.toISOString() ?? null,
      observedAt: cell.observedAt?.toISOString() ?? null,
      settled: settledState(
        {
          expiresAt: cell.expiresAt,
          trackerSeenAt: trackerSeen.get(character.account.id) ?? null,
          characterSeenAt: new Date(character.sourceLastSeenAt),
          tracked: tracked.has(character.id) && !recordedLines.has(`${character.id}:${skillLine}`),
          reagents: reagents.status,
        },
        now,
        options,
      ),
      durationSeconds: group.durationSeconds,
      cycleSeconds: cycles.get(cell.groupKey) ?? null,
      reagents: reagents.lines.map((line) => ({ ...line, name: itemLabel(names, String(line.itemId)) })),
      costCopper: choice?.evaluation?.costMarket ?? null,
      saleCopper: choice?.evaluation?.outputNet ?? null,
      profitCopper: profit,
      profitPerDayCopper: profitPerDay(profit, cycles.get(cell.groupKey) ?? null),
      alternatives: Math.max(0, choices.length - 1),
      spells: [...new Set([...(cell.lastSpell !== null ? [cell.lastSpell] : []), ...cell.known])].sort((a, b) => a - b),
    });
  }

  // Potentiel au rythme le plus soutenu déjà observé, chaque cooldown rentable relancé dès qu'il se termine.
  // Null tant qu'aucun cycle n'est mesuré (deux utilisations d'un même personnage).
  const project = (days: number) => {
    let total = 0;
    let known = false;
    for (const row of rows) {
      if (row.profitCopper === null || row.profitCopper <= 0) continue;
      const uses = projectedUses(row.expiresAt ? new Date(row.expiresAt) : null, row.cycleSeconds, now, days * DAY);
      if (uses === null) continue;
      known = true;
      total += uses * row.profitCopper;
    }
    return known ? total : null;
  };
  const seenTimes = [...trackerSeen.values()].map((date) => date.getTime());

  return {
    rows,
    trackerSeenAt: seenTimes.length > 0 ? new Date(Math.max(...seenTimes)).toISOString() : null,
    trackedAccounts: trackerSeen.size,
    craftableNow: economy ? economy.crafts.filter((craft) => craft.craftableFromStock > 0).length : null,
    profit7: project(7),
    profit30: project(30),
    market: economy ? { label: economy.market.label, lastDay: economy.lastImport?.lastDay ?? null } : null,
    groups: [...groups.values()].map((group) => {
      const label = group.label || (recipes.has(group.spells[0]) ? itemLabel(names, String(recipes.get(group.spells[0])!.outputItemId)) : `Sort ${group.spells[0]}`);
      const spells = [...group.spells].sort((a, b) => a - b);
      return {
        key: group.key,
        label,
        skillLine: group.spells.map((spellId) => recipes.get(spellId)?.skillLine ?? null).find((line) => line !== null) ?? null,
        durationSeconds: group.durationSeconds,
        cycleSeconds: cycles.get(group.key) ?? null,
        spells,
        recipes: spells.map((spellId) => {
          const recipe = recipes.get(spellId);
          return { spellId, label: recipe ? itemLabel(names, String(recipe.outputItemId)) : label };
        }),
      };
    }),
    options,
  };
}

/** Rentabilité d'une recette à cooldown au prix du marché, avec le stock de tous les personnages. */
function evaluateWith(economy: EconomyContext, recipe: RecipeInfo): CraftEvaluation {
  return evaluateRecipe(
    { spellId: recipe.spellId, skillLine: recipe.skillLine, outputItemId: recipe.outputItemId, outputQuantity: recipe.outputQuantity, cooldown: true, reagents: recipe.reagents },
    (key) => economy.stats.get(key),
    (key) => economy.vendor.get(key),
    (key) => economy.stock.get(key) ?? 0,
    { ...DEFAULT_CRAFT_OPTIONS, auctionCut: economy.auctionCut },
  );
}
