import type { CooldownRow } from "./board";
import { liveState, STATE_ORDER, type CooldownState } from "./engine";

// Filtres, tris et compteurs du tableau des cooldowns, recalculés dans le navigateur à chaque
// seconde : fonctions pures, testées sans navigateur.

export type Availability = "all" | "ready" | "day" | "cooling" | "attention";

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  all: "Toutes",
  ready: "Disponibles",
  day: "Disponibles sous 24 h",
  cooling: "En recharge",
  attention: "À vérifier (composants, données)",
};

export type BoardSort = "state" | "remaining" | "next" | "profit" | "daily" | "character" | "profession";

export const SORT_LABELS: Record<BoardSort, string> = {
  state: "Disponibles d'abord",
  remaining: "Temps restant",
  next: "Prochaine disponibilité",
  profit: "Bénéfice",
  daily: "Rentabilité par jour",
  character: "Personnage",
  profession: "Métier",
};

export type BoardFilter = {
  character: string;
  account: number | null;
  realm: string | null;
  /** Ligne de compétence ; « none » : métier inconnu. */
  profession: number | "none" | null;
  group: string | null;
  availability: Availability;
  profitableOnly: boolean;
};

export const NO_BOARD_FILTER: BoardFilter = { character: "", account: null, realm: null, profession: null, group: null, availability: "all", profitableOnly: false };

const DAY_MS = 86_400_000;
const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export const expiresMs = (row: Pick<CooldownRow, "expiresAt">) => (row.expiresAt === null ? null : Date.parse(row.expiresAt));

export const stateOf = (row: Pick<CooldownRow, "expiresAt" | "settled">, nowMs: number, soonSeconds: number): CooldownState =>
  liveState(expiresMs(row), row.settled, nowMs, soonSeconds);

/** Recharge en cours : en recharge ou bientôt disponible. */
const cooling = (state: CooldownState) => state === "cooldown" || state === "soon";

export function filterRows(rows: readonly CooldownRow[], filter: BoardFilter, nowMs: number, soonSeconds: number): CooldownRow[] {
  const query = fold(filter.character);
  return rows.filter((row) => {
    if (query && !fold(row.characterName).includes(query)) return false;
    if (filter.account !== null && row.accountId !== filter.account) return false;
    if (filter.realm !== null && row.realm !== filter.realm) return false;
    if (filter.profession === "none" ? row.skillLine !== null : filter.profession !== null && row.skillLine !== filter.profession) return false;
    if (filter.group !== null && row.groupLabel !== filter.group) return false;
    if (filter.profitableOnly && !(row.profitCopper !== null && row.profitCopper > 0)) return false;
    const state = stateOf(row, nowMs, soonSeconds);
    switch (filter.availability) {
      case "ready":
        return state === "ready";
      case "day": {
        const end = expiresMs(row);
        return state === "ready" || (cooling(state) && end !== null && end - nowMs <= DAY_MS);
      }
      case "cooling":
        return cooling(state);
      case "attention":
        return state === "missing" || state === "estimated" || state === "likely" || state === "stale" || state === "unknown";
      default:
        return true;
    }
  });
}

export function sortRows(rows: readonly CooldownRow[], sort: BoardSort, nowMs: number, soonSeconds: number): CooldownRow[] {
  const byName = (a: CooldownRow, b: CooldownRow) => collator.compare(a.characterName, b.characterName) || collator.compare(a.groupLabel, b.groupLabel);
  // Temps restant : 0 une fois la recharge terminée ; une fin inconnue passe après toutes les autres.
  const remaining = (row: CooldownRow) => {
    const end = expiresMs(row);
    return end === null ? Number.MAX_SAFE_INTEGER : Math.max(0, end - nowMs);
  };
  // Valeur absente toujours en dernier ; jamais Infinity − Infinity, qui donnerait NaN et un tri incohérent.
  const descending = (value: (row: CooldownRow) => number | null) => (a: CooldownRow, b: CooldownRow) => {
    const left = value(a);
    const right = value(b);
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
    return right - left;
  };
  const compare: Record<BoardSort, (a: CooldownRow, b: CooldownRow) => number> = {
    state: (a, b) =>
      STATE_ORDER.indexOf(stateOf(a, nowMs, soonSeconds)) - STATE_ORDER.indexOf(stateOf(b, nowMs, soonSeconds)) ||
      descending((row) => row.profitCopper)(a, b) ||
      remaining(a) - remaining(b),
    remaining: (a, b) => remaining(a) - remaining(b),
    // Prochaine disponibilité : les recharges en cours, la plus proche d'abord ; puis le reste.
    next: (a, b) => {
      const next = (row: CooldownRow) => {
        const end = expiresMs(row);
        return end !== null && end > nowMs ? end : Number.MAX_SAFE_INTEGER;
      };
      return next(a) - next(b) || remaining(a) - remaining(b);
    },
    profit: descending((row) => row.profitCopper),
    daily: descending((row) => row.profitPerDayCopper),
    character: () => 0,
    profession: (a, b) => collator.compare(a.professionName ?? "￿", b.professionName ?? "￿"),
  };
  return [...rows].sort((a, b) => compare[sort](a, b) || byName(a, b));
}

export type BoardCounts = { ready: number; cooling: number; withinDay: number; attention: number; readyProfit: number | null };

/** Compteurs de l'en-tête : un cooldown partagé compte une fois par personnage, jamais par recette. */
export function countRows(rows: readonly CooldownRow[], nowMs: number, soonSeconds: number): BoardCounts {
  const counts: BoardCounts = { ready: 0, cooling: 0, withinDay: 0, attention: 0, readyProfit: null };
  for (const row of rows) {
    const state = stateOf(row, nowMs, soonSeconds);
    if (state === "ready") {
      counts.ready++;
      if (row.profitCopper !== null && row.profitCopper > 0) counts.readyProfit = (counts.readyProfit ?? 0) + row.profitCopper;
    } else if (cooling(state)) {
      counts.cooling++;
      const end = expiresMs(row);
      if (end !== null && end - nowMs <= DAY_MS) counts.withinDay++;
    } else {
      counts.attention++;
    }
  }
  return counts;
}

/** Compte à rebours : « 2 j 4 h », « 3 h 12 min », « 12 min 05 s », « 40 s ». */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  if (days > 0) return hours > 0 ? `${days} j ${hours} h` : `${days} j`;
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, "0")} min`;
  if (minutes > 0) return `${minutes} min ${String(seconds).padStart(2, "0")} s`;
  return `${seconds} s`;
}

/** Valeurs proposées par les listes de filtres, tirées des lignes elles-mêmes. */
export function filterOptions(rows: readonly CooldownRow[]) {
  const accounts = new Map<number, string>();
  const realms = new Set<string>();
  const professions = new Map<number | "none", string>();
  const groups = new Set<string>();
  for (const row of rows) {
    accounts.set(row.accountId, row.accountLabel);
    if (row.realm) realms.add(row.realm);
    professions.set(row.skillLine ?? "none", row.professionName ?? (row.skillLine === null ? "Métier inconnu" : `Métier ${row.skillLine}`));
    groups.add(row.groupLabel);
  }
  const byLabel = <T>(entries: [T, string][]) => entries.sort((a, b) => collator.compare(a[1], b[1]));
  return {
    accounts: byLabel([...accounts.entries()]),
    realms: [...realms].sort(collator.compare),
    professions: byLabel([...professions.entries()]),
    groups: [...groups].sort(collator.compare),
  };
}
