// Moteur des cooldowns de métier : fonctions pures, sans base ni horloge implicite (voir
// docs/CRAFTTRACKER-DATA-MODEL.md). Une absence d'information n'est jamais « disponible ».

export type CooldownState = "ready" | "soon" | "cooldown" | "missing" | "estimated" | "likely" | "stale" | "unknown" | "not-learned";

export const STATE_LABELS: Record<CooldownState, string> = {
  ready: "Disponible",
  soon: "Bientôt disponible",
  cooldown: "En recharge",
  missing: "Composants manquants",
  estimated: "Disponibilité estimée",
  likely: "Probablement disponible",
  stale: "Données obsolètes",
  unknown: "État inconnu",
  "not-learned": "Recette non apprise",
};

/** Couleur de chaque état : vert, orange, bleu, rouge, gris. */
export const STATE_TONES: Record<CooldownState, "ok" | "warn" | "info" | "danger" | "muted"> = {
  ready: "ok",
  soon: "warn",
  cooldown: "info",
  missing: "danger",
  estimated: "muted",
  likely: "muted",
  stale: "muted",
  unknown: "muted",
  "not-learned": "muted",
};

/** Ordre d'affichage par défaut : ce qui se fait maintenant d'abord. */
export const STATE_ORDER: CooldownState[] = ["ready", "missing", "estimated", "likely", "soon", "cooldown", "stale", "unknown", "not-learned"];

export type EngineOptions = {
  /** En deçà, une recharge en cours est « bientôt disponible ». */
  soonSeconds: number;
  /** Au-delà, le dernier fichier Craft Tracker du compte est trop vieux pour dire « disponible ». */
  staleSeconds: number;
  /** Écart toléré entre la dernière apparition du personnage (AltBoard) et l'écriture du fichier Craft Tracker. */
  playedToleranceSeconds: number;
};

export const DEFAULT_ENGINE_OPTIONS: EngineOptions = { soonSeconds: 3_600, staleSeconds: 7 * 86_400, playedToleranceSeconds: 900 };

export type ReagentStatus = "ok" | "missing" | "unknown";

export type CooldownFacts = {
  /** Fin la plus tardive connue parmi les sorts du groupe ; null : jamais relevée. */
  expiresAt: Date | null;
  /** Écriture du fichier Craft Tracker le plus récent du compte, tous PC confondus. */
  trackerSeenAt: Date | null;
  /** Dernière apparition du personnage en jeu, selon AltBoard. */
  characterSeenAt: Date | null;
  /**
   * Personnage cité par un fichier Craft Tracker, même sans recharge, et sans autre recharge relevée dans
   * le même métier (elle pourrait être partagée). L'addon n'écrit une recharge que tant qu'elle court :
   * une fois terminée avant le premier relevé, il n'en reste aucune trace.
   */
  tracked?: boolean;
  reagents: ReagentStatus;
};

/**
 * État une fois la recharge terminée, selon la fraîcheur des données et les composants. Ne dépend de
 * l'heure que par l'âge du fichier Craft Tracker.
 */
export function settledState(facts: CooldownFacts, now: Date, options: EngineOptions = DEFAULT_ENGINE_OPTIONS): CooldownState {
  const stale = facts.trackerSeenAt === null || now.getTime() - facts.trackerSeenAt.getTime() > options.staleSeconds * 1000;
  // Jamais relevée chez un personnage que Craft Tracker suit : sans doute prête. Pas une certitude :
  // l'addon ne voit un cooldown qu'à l'ouverture du métier ou au craft.
  if (facts.expiresAt === null) return facts.tracked && !stale ? "likely" : "unknown";
  if (facts.trackerSeenAt === null || stale) return "stale";
  // Joué après le dernier fichier Craft Tracker et après la fin de la recharge : il a pu s'en servir
  // sur un PC dont le fichier n'est pas arrivé. Joué avant la fin, il ne le pouvait pas.
  const seen = facts.characterSeenAt?.getTime();
  if (seen !== undefined && seen > facts.trackerSeenAt.getTime() + options.playedToleranceSeconds * 1000 && seen > facts.expiresAt.getTime()) return "estimated";
  if (facts.reagents === "missing") return "missing";
  return "ready";
}

/** État à l'instant donné : une recharge en cours est certaine, quel que soit l'âge des données. */
export function cooldownState(facts: CooldownFacts, now: Date, options: EngineOptions = DEFAULT_ENGINE_OPTIONS): CooldownState {
  return liveState(facts.expiresAt?.getTime() ?? null, settledState(facts, now, options), now.getTime(), options.soonSeconds);
}

/** État recalculé côté navigateur à chaque seconde : fin de recharge, état une fois terminée. */
export function liveState(expiresAtMs: number | null, settled: CooldownState, nowMs: number, soonSeconds: number): CooldownState {
  if (expiresAtMs === null) return settled;
  const remaining = expiresAtMs - nowMs;
  if (remaining > 0) return remaining <= soonSeconds * 1000 ? "soon" : "cooldown";
  return settled;
}

/** Composants d'une recette face au stock d'un personnage : ce qui manque, unité par unité. */
export function reagentStatus(
  reagents: readonly { itemId: number; quantity: number }[] | null,
  stockOf: (itemId: number) => number,
): { status: ReagentStatus; lines: { itemId: number; need: number; have: number }[] } {
  if (reagents === null || reagents.length === 0) return { status: "unknown", lines: [] };
  const lines = reagents.map((reagent) => ({ itemId: reagent.itemId, need: reagent.quantity, have: stockOf(reagent.itemId) }));
  return { status: lines.every((line) => line.have >= line.need) ? "ok" : "missing", lines };
}

/**
 * Utilisations possibles dans la fenêtre, si chaque recharge est utilisée dès qu'elle se termine.
 * Null sans durée connue : rien n'est inventé.
 */
export function projectedUses(expiresAt: Date | null, durationSeconds: number | null, now: Date, windowSeconds: number): number | null {
  if (expiresAt === null || durationSeconds === null || durationSeconds <= 0) return null;
  const first = Math.max(now.getTime(), expiresAt.getTime());
  const end = now.getTime() + windowSeconds * 1000;
  if (first > end) return 0;
  return 1 + Math.floor((end - first) / (durationSeconds * 1000));
}

export type RecipeChoice = { profit: number | null; craftable: boolean };

/**
 * Recette à lancer pour un cooldown partagé : la plus rentable de celles faisables avec le stock du
 * personnage, sinon la plus rentable de toutes ; un profit inconnu passe après les profits connus. À
 * égalité, l'ordre reçu (la dernière utilisée d'abord) départage.
 */
export function chooseRecipe<C extends RecipeChoice>(choices: readonly C[]): C | null {
  if (choices.length === 0) return null;
  const byProfit = (a: C, b: C) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity);
  const craftable = choices.filter((choice) => choice.craftable);
  const pool = craftable.length > 0 ? craftable : choices;
  return [...pool].sort((a, b) => byProfit(a, b) || choices.indexOf(a) - choices.indexOf(b))[0];
}

/**
 * Craft Tracker 2.1.0 ne suit que les recharges d'au moins 55 minutes (deux heures en 2.0.x) : les
 * transmutations d'une heure de WoW Forever en sont. Deux utilisations d'un même cooldown plus
 * rapprochées sont un doublon, jamais un cycle.
 */
export const MIN_CYCLE_SECONDS = 55 * 60;

export type ObservedUse = { groupKey: string; characterId: number; expiresAt: Date };

/**
 * Cycle observé par cooldown : le plus court intervalle entre deux utilisations successives d'un
 * même personnage, tous personnages confondus. Toujours au moins égal à la vraie durée (une
 * utilisation manquée ne fait que l'allonger) : les calculs par jour qui s'en servent restent
 * prudents. La durée apprise de Craft Tracker n'est qu'un minimum (fin de recharge moins heure du
 * fichier) et gonflerait le bénéfice par jour d'un fichier écrit en fin de recharge.
 */
export function observedCycles(uses: readonly ObservedUse[]): Map<string, number> {
  const series = new Map<string, { groupKey: string; times: number[] }>();
  for (const use of uses) {
    const key = `${use.groupKey}:${use.characterId}`;
    const entry = series.get(key) ?? { groupKey: use.groupKey, times: [] };
    entry.times.push(use.expiresAt.getTime() / 1000);
    series.set(key, entry);
  }
  const cycles = new Map<string, number>();
  for (const { groupKey, times } of series.values()) {
    times.sort((x, y) => x - y);
    for (let index = 1; index < times.length; index++) {
      const gap = Math.round(times[index] - times[index - 1]);
      if (gap < MIN_CYCLE_SECONDS) continue;
      cycles.set(groupKey, Math.min(cycles.get(groupKey) ?? Infinity, gap));
    }
  }
  return cycles;
}

/** Profit par jour d'un cooldown : profit d'une utilisation rapporté à son cycle. */
export function profitPerDay(profit: number | null, durationSeconds: number | null): number | null {
  if (profit === null || durationSeconds === null || durationSeconds <= 0) return null;
  return Math.round((profit * 86_400) / durationSeconds);
}
