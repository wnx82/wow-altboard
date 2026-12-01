import { brusselsDay } from "@/lib/wow/format";

// Période des statistiques de production, lue dans l'URL : 7, 30, 90 ou 365 jours, ou deux dates
// (jours civils de Bruxelles). Toute autre valeur donne la période par défaut.

export const STATS_PERIODS = [
  { key: "7", label: "7 jours", days: 7 },
  { key: "30", label: "30 jours", days: 30 },
  { key: "90", label: "90 jours", days: 90 },
  { key: "365", label: "1 an", days: 365 },
] as const;

const DEFAULT_KEY = "30";
const DAY_MS = 86_400_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** Une période libre ne remonte pas au-delà de trois ans. */
const MAX_CUSTOM_DAYS = 3 * 366;

export type StatsPeriod = { key: string; label: string; from: Date; to: Date; fromDay: string; toDay: string; custom: boolean };

/** Minuit à Bruxelles du jour donné (heure d'hiver UTC+1, d'été UTC+2). */
export function brusselsMidnight(day: string): Date {
  const utc = Date.parse(`${day}T00:00:00Z`);
  for (const offset of [1, 2]) {
    const candidate = utc - offset * 3_600_000;
    if (brusselsDay(candidate) === day && brusselsDay(candidate - 1) !== day) return new Date(candidate);
  }
  return new Date(utc);
}

const validDay = (value: unknown): value is string =>
  typeof value === "string" && DAY_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export function readStatsPeriod(params: Record<string, string | string[] | undefined>, now: Date): StatsPeriod {
  const { from, to } = params;
  if (validDay(from) && validDay(to) && from <= to) {
    const start = brusselsMidnight(from);
    const endDay = new Date(Date.parse(`${to}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
    const end = new Date(Math.min(brusselsMidnight(endDay).getTime() - 1, now.getTime()));
    if (start < end && (end.getTime() - start.getTime()) / DAY_MS <= MAX_CUSTOM_DAYS) {
      return { key: "custom", label: `du ${from} au ${to}`, from: start, to: end, fromDay: from, toDay: to, custom: true };
    }
  }
  const preset = STATS_PERIODS.find((entry) => entry.key === params.period) ?? STATS_PERIODS.find((entry) => entry.key === DEFAULT_KEY)!;
  const start = new Date(now.getTime() - preset.days * DAY_MS);
  return { key: preset.key, label: `sur ${preset.label}`, from: start, to: now, fromDay: brusselsDay(start), toDay: brusselsDay(now), custom: false };
}
