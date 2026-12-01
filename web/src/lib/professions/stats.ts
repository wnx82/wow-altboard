import { and, asc, desc, eq, gt, gte, inArray, lt, lte, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as t from "@/db/schema";
import type { CharacterListItem } from "@/lib/dashboard/queries";
import type { EconomyContext } from "@/lib/economy/load";
import { brusselsDay } from "@/lib/wow/format";
import type { BoardGroup } from "./board";

// Statistiques des cooldowns de métier sur une période. Seules les utilisations de cooldowns sont
// connues (Craft Tracker ne relève pas les autres crafts) : une utilisation = une nouvelle fin de
// recharge, datée du fichier qui l'a révélée. Valeurs au prix actuel du marché, jamais inventées.

const DAY = 86_400;
/** Un cooldown disponible depuis plus d'un jour sans être relancé compte comme oublié. */
export const FORGOTTEN_SECONDS = DAY;

export type UseFact = {
  characterId: number;
  groupKey: string;
  spellId: number;
  expiresAt: Date;
  observedAt: Date;
};

export type RecipeValue = { outputQuantity: number; value: number | null; cost: number | null; profit: number | null };

export type Period = { from: Date; to: Date };

export type UseTotals = { uses: number; quantity: number; value: number; cost: number; profit: number; unpriced: number };

export type PairStats = UseTotals & {
  characterId: number;
  groupKey: string;
  /** Utilisations possibles sur la période observée, au cycle mesuré ; null sans cycle. */
  possible: number | null;
  utilization: number | null;
  /** Temps cumulé où le cooldown était disponible sans être relancé (estimation au cycle). */
  idleSeconds: number | null;
  /** Périodes de plus d'un jour sans relance. */
  forgotten: number | null;
};

export type DayStats = { day: string; uses: number; value: number };

export type UseSummary = { totals: UseTotals; pairs: PairStats[]; days: DayStats[] };

const empty = (): UseTotals => ({ uses: 0, quantity: 0, value: 0, cost: 0, profit: 0, unpriced: 0 });

function add(totals: UseTotals, value: RecipeValue | undefined) {
  totals.uses++;
  if (!value) {
    totals.unpriced++;
    return;
  }
  totals.quantity += value.outputQuantity;
  if (value.value === null || value.cost === null || value.profit === null) totals.unpriced++;
  totals.value += value.value ?? 0;
  totals.cost += value.cost ?? 0;
  totals.profit += value.profit ?? 0;
}

/**
 * Résumé des utilisations relevées dans la période. `history` contient aussi les utilisations
 * antérieures, pour mesurer l'inactivité qui chevauche le début de la période.
 */
export function summarizeUses(
  history: readonly UseFact[],
  period: Period,
  now: Date,
  cycleOf: (groupKey: string) => number | null,
  valueOf: (spellId: number) => RecipeValue | undefined,
): UseSummary {
  const from = period.from.getTime() / 1000;
  const end = Math.min(period.to.getTime(), now.getTime()) / 1000;
  const inPeriod = (use: UseFact) => use.observedAt >= period.from && use.observedAt <= period.to;
  const totals = empty();
  const days = new Map<string, DayStats>();
  // Jours de la période, à l'heure de Bruxelles, même vides : le graphique ne saute aucun jour.
  for (let at = period.from.getTime(); at <= Math.min(period.to.getTime(), now.getTime()); at += DAY * 1000) {
    const day = brusselsDay(at);
    days.set(day, { day, uses: 0, value: 0 });
  }

  const series = new Map<string, UseFact[]>();
  for (const use of history) {
    const key = `${use.characterId}:${use.groupKey}`;
    series.set(key, [...(series.get(key) ?? []), use]);
  }

  const pairs: PairStats[] = [];
  for (const uses of series.values()) {
    uses.sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
    const { characterId, groupKey } = uses[0];
    const pair: PairStats = { ...empty(), characterId, groupKey, possible: null, utilization: null, idleSeconds: null, forgotten: null };
    for (const use of uses.filter(inPeriod)) {
      const value = valueOf(use.spellId);
      add(pair, value);
      add(totals, value);
      const day = days.get(brusselsDay(use.observedAt));
      if (day) {
        day.uses++;
        day.value += value?.value ?? 0;
      }
    }

    const cycle = cycleOf(groupKey);
    if (cycle !== null) {
      // Fenêtre observée : depuis le premier relevé de ce cooldown pour ce personnage.
      const start = Math.max(from, uses[0].observedAt.getTime() / 1000);
      const window = end - start;
      if (window > 0) {
        // Chaque utilisation relevée prouve une occasion : jamais moins d'occasions que d'utilisations,
        // sinon les totaux (somme des utilisations sur somme des occasions) dépasseraient 100 %.
        pair.possible = Math.max(1, pair.uses, Math.floor(window / cycle));
        pair.utilization = pair.uses / pair.possible;
      }
      // Disponible de la fin d'une recharge jusqu'à la relance suivante (fin suivante moins un cycle),
      // ou jusqu'à maintenant pour la dernière.
      let idle = 0;
      let forgotten = 0;
      for (let index = 0; index < uses.length; index++) {
        const availableFrom = uses[index].expiresAt.getTime() / 1000;
        const relaunch = index + 1 < uses.length ? uses[index + 1].expiresAt.getTime() / 1000 - cycle : end;
        const clipped = Math.min(relaunch, end) - Math.max(availableFrom, from);
        if (clipped <= 0) continue;
        idle += clipped;
        if (clipped > FORGOTTEN_SECONDS) forgotten++;
      }
      pair.idleSeconds = Math.round(idle);
      pair.forgotten = forgotten;
    }
    pairs.push(pair);
  }
  return { totals, pairs, days: [...days.values()] };
}

export type RankChange = { characterId: number; skillLine: number; name: string; before: number | null; after: number | null; maxRank: number | null };

type Snapshot = { characterId: number; professions: { skillLine: number; name: string; rank: number | null }[] };

/** Rangs au début de la période (dernier relevé antérieur) et aujourd'hui ; métiers appris compris. */
export function rankChanges(before: readonly Snapshot[], characters: readonly Pick<CharacterListItem, "id" | "professions">[]): RankChange[] {
  const earlier = new Map(before.map((snapshot) => [snapshot.characterId, snapshot.professions]));
  const changes: RankChange[] = [];
  for (const character of characters) {
    const past = earlier.get(character.id);
    if (!past) continue;
    for (const profession of character.professions) {
      const previous = past.find((entry) => entry.skillLine === profession.skillLine);
      const before = previous?.rank ?? null;
      if (before === profession.rank) continue;
      changes.push({ characterId: character.id, skillLine: profession.skillLine, name: profession.name, before, after: profession.rank, maxRank: profession.maxRank });
    }
  }
  return changes.sort((a, b) => (b.after ?? 0) - (b.before ?? 0) - ((a.after ?? 0) - (a.before ?? 0)));
}

export type SalesSummary = { sales: number; quantity: number; net: number; items: number };

export type CooldownStats = {
  summary: UseSummary;
  ranks: RankChange[];
  sales: SalesSummary;
};

/** Lit utilisations, relevés antérieurs et ventes de la période ; les calculs sont dans les fonctions pures. */
export async function loadCooldownStats(
  db: Database,
  characters: readonly CharacterListItem[],
  groups: readonly BoardGroup[],
  economy: EconomyContext | null,
  period: Period,
  now: Date,
): Promise<CooldownStats> {
  const ids = characters.map((character) => character.id);
  const groupOf = new Map<number, BoardGroup>();
  for (const group of groups) for (const spellId of group.spells) groupOf.set(spellId, group);
  // Les utilisations d'avant la période servent à mesurer l'inactivité qui la chevauche.
  const historyFrom = new Date(period.from.getTime() - 60 * DAY * 1000);
  const [useRows, snapshotRows] = await Promise.all([
    ids.length === 0
      ? []
      : db
          .select({ characterId: t.cooldownUses.characterId, spellId: t.cooldownUses.spellId, expiresAt: t.cooldownUses.expiresAt, observedAt: t.cooldownUses.observedAt })
          .from(t.cooldownUses)
          .where(and(inArray(t.cooldownUses.characterId, ids), gt(t.cooldownUses.expiresAt, historyFrom), lte(t.cooldownUses.observedAt, period.to)))
          .orderBy(asc(t.cooldownUses.expiresAt)),
    ids.length === 0
      ? []
      : db
          .selectDistinctOn([t.characterSnapshots.characterId], {
            characterId: t.characterSnapshots.characterId,
            professions: sql<Snapshot["professions"] | null>`${t.characterSnapshots.data}->'professions'`,
          })
          .from(t.characterSnapshots)
          .where(and(inArray(t.characterSnapshots.characterId, ids), lt(t.characterSnapshots.capturedAt, period.from)))
          .orderBy(t.characterSnapshots.characterId, desc(t.characterSnapshots.capturedAt)),
  ]);

  const uses: UseFact[] = useRows.map((row) => ({ ...row, groupKey: groupOf.get(row.spellId)?.key ?? `s${row.spellId}` }));
  const crafts = new Map((economy?.crafts ?? []).map((craft) => [craft.spellId, craft]));
  const quantities = new Map((economy?.recipes ?? []).map((recipe) => [recipe.spellId, recipe.outputQuantity]));
  const valueOf = (spellId: number): RecipeValue | undefined => {
    const craft = crafts.get(spellId);
    const quantity = quantities.get(spellId);
    if (quantity === undefined) return undefined;
    return { outputQuantity: quantity, value: craft?.outputGross ?? null, cost: craft?.costMarket ?? null, profit: craft?.profit ?? null };
  };
  const cycles = new Map(groups.map((group) => [group.key, group.cycleSeconds]));
  const summary = summarizeUses(uses, period, now, (key) => cycles.get(key) ?? null, valueOf);

  // Ventes relevées par EZAuctioneer des objets que produisent les recettes à cooldown.
  const outputs = [...new Set((economy?.recipes ?? []).filter((recipe) => groupOf.has(recipe.spellId) || recipe.cooldown).map((recipe) => recipe.outputItemId))];
  const [sales] =
    outputs.length === 0
      ? [null]
      : await db
          .select({
            sales: sql<number>`count(*)::int`,
            quantity: sql<number>`coalesce(sum(${t.resaleEvents.quantity}), 0)::bigint`,
            net: sql<number>`coalesce(sum(coalesce(${t.resaleEvents.amountCopper}, 0) - coalesce(${t.resaleEvents.feeCopper}, 0)), 0)::bigint`,
            items: sql<number>`count(distinct ${t.resaleEvents.itemId})::int`,
          })
          .from(t.resaleEvents)
          .innerJoin(t.resalePortfolios, eq(t.resalePortfolios.id, t.resaleEvents.portfolioId))
          .where(
            and(
              eq(t.resaleEvents.kind, "sale"),
              inArray(t.resaleEvents.itemId, outputs),
              gte(t.resaleEvents.occurredAt, period.from),
              lte(t.resaleEvents.occurredAt, period.to),
            ),
          );

  return {
    summary,
    ranks: rankChanges(
      snapshotRows.filter((row) => Array.isArray(row.professions)).map((row) => ({ characterId: row.characterId, professions: row.professions! })),
      characters,
    ),
    sales: { sales: Number(sales?.sales ?? 0), quantity: Number(sales?.quantity ?? 0), net: Number(sales?.net ?? 0), items: Number(sales?.items ?? 0) },
  };
}
