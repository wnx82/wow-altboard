import type { CooldownRow } from "@/lib/professions/board";
import { STATE_LABELS, type CooldownState } from "@/lib/professions/engine";
import { brusselsMidnight } from "@/lib/professions/period";
import { FORGOTTEN_SECONDS } from "@/lib/professions/stats";
import { stateOf } from "@/lib/professions/view";
import { brusselsDay, formatDuration, formatMoney, PLAYER_TIME_ZONE } from "@/lib/wow/format";
import type { NotifyEventKey } from "./config";
import type { NotificationEvent } from "./events";

// Notifications des cooldowns de métier relevés par Craft Tracker. Pur, sans base ni réseau : le
// passage des notifications charge le tableau des cooldowns et range l'état renvoyé.
//
// Chaque fin de recharge n'est annoncée qu'une fois par type (disponible, bientôt, inutilisé) :
// l'état garde, par personnage et par cooldown, la fin de recharge déjà annoncée. Il avance à chaque
// passage, que l'événement soit coché ou non. L'état réel est toujours envoyé : une disponibilité
// estimée ou des composants manquants le disent ; des données obsolètes ou inconnues ne sont jamais
// annoncées comme disponibles.

export type CooldownNotices = Record<string, { ready?: string; soon?: string; idle?: string }>;

/** Heure (Bruxelles) à partir de laquelle le résumé quotidien part. */
export const COOLDOWN_DIGEST_HOUR = 8;
/** Disponible depuis au moins ce délai sans relance : inutilisé (le « cooldown oublié » des statistiques). */
export const IDLE_SECONDS = FORGOTTEN_SECONDS;

/** États où le cooldown peut être lancé. */
const AVAILABLE: ReadonlySet<CooldownState> = new Set(["ready", "estimated", "missing"]);
const KINDS = ["ready", "soon", "idle"] as const;
const HOUR = 3_600_000;

export type CooldownFact = {
  characterId: number;
  character: string;
  realm: string;
  account: string;
  cooldown: string;
  profession: string | null;
  state: CooldownState;
  stateLabel: string;
  expiresAt: string;
  /** Bénéfice d'une utilisation au prix du marché ; null sans prix ou sans recette connue. */
  profitCopper: number | null;
  /** Secondes avant la fin de recharge (bientôt disponible) ou depuis (inutilisé). */
  seconds?: number;
};

const factOf = (row: CooldownRow, state: CooldownState, seconds?: number): CooldownFact => ({
  characterId: row.characterId,
  character: row.characterName,
  realm: row.realm,
  account: row.accountLabel,
  cooldown: row.groupLabel,
  profession: row.professionName,
  state,
  stateLabel: STATE_LABELS[state],
  expiresAt: row.expiresAt!,
  profitCopper: row.profitCopper,
  ...(seconds === undefined ? {} : { seconds }),
});

/** Précision ajoutée à « disponible » quand l'état n'est pas une disponibilité certaine. */
const caveat = (fact: CooldownFact) =>
  fact.state === "estimated" ? "disponibilité estimée : le personnage a joué depuis le dernier relevé" : fact.state === "missing" ? "composants manquants" : null;

const profitNote = (facts: readonly CooldownFact[]) => {
  const profit = facts.reduce((sum, fact) => sum + Math.max(0, fact.profitCopper ?? 0), 0);
  return profit > 0 ? ` Bénéfice estimé : ${formatMoney(profit)}.` : "";
};

const plural = (count: number) => (count > 1 ? "s" : "");

export function cooldownReadyEvent(facts: readonly CooldownFact[]): NotificationEvent {
  const text =
    facts.length === 1
      ? `${facts[0].cooldown} disponible pour ${facts[0].character}${caveat(facts[0]) ? ` (${caveat(facts[0])})` : ""}.`
      : `${facts.length} cooldowns de métier disponibles : ${facts
          .map((fact) => `${fact.cooldown} pour ${fact.character}${caveat(fact) ? ` (${caveat(fact)})` : ""}`)
          .join(", ")}.`;
  return { key: "cooldownReady", event: "cooldown.ready", text: text + profitNote(facts), data: { cooldowns: facts } };
}

export function cooldownSoonEvent(facts: readonly CooldownFact[]): NotificationEvent {
  const text =
    facts.length === 1
      ? `${facts[0].cooldown} disponible pour ${facts[0].character} dans ${formatDuration(facts[0].seconds ?? 0)}.`
      : `${facts.length} cooldowns de métier bientôt disponibles : ${facts
          .map((fact) => `${fact.cooldown} pour ${fact.character} (${formatDuration(fact.seconds ?? 0)})`)
          .join(", ")}.`;
  return { key: "cooldownSoon", event: "cooldown.soon", text, data: { cooldowns: facts } };
}

export function cooldownIdleEvent(facts: readonly CooldownFact[]): NotificationEvent {
  const text =
    facts.length === 1
      ? `${facts[0].cooldown} disponible pour ${facts[0].character} depuis ${formatDuration(facts[0].seconds ?? 0)}, sans relance.`
      : `${facts.length} cooldowns de métier disponibles depuis plus d'un jour : ${facts
          .map((fact) => `${fact.cooldown} pour ${fact.character} (${formatDuration(fact.seconds ?? 0)})`)
          .join(", ")}.`;
  return { key: "cooldownIdle", event: "cooldown.idle", text: text + profitNote(facts), data: { cooldowns: facts } };
}

/**
 * Cooldowns devenus disponibles, bientôt disponibles ou inutilisés depuis le passage précédent.
 * `previous` null : premier relevé ; l'état prend les valeurs du moment et rien n'est annoncé.
 * `soonSeconds` : délai du rappel « bientôt disponible ». `announced` : lignes qui peuvent être
 * annoncées (les cooldowns suivis) ; l'état des autres avance quand même, si bien qu'un cooldown
 * suivi plus tard n'annonce rien de son passé.
 */
export function cooldownNotifications(
  rows: readonly CooldownRow[],
  previous: CooldownNotices | null,
  now: Date,
  soonSeconds: number,
  wanted: ReadonlySet<NotifyEventKey>,
  announced: (row: CooldownRow) => boolean = () => true,
): { events: NotificationEvent[]; notices: CooldownNotices } {
  const nowMs = now.getTime();
  const notices: CooldownNotices = {};
  const ready: CooldownFact[] = [];
  const soon: CooldownFact[] = [];
  const idle: CooldownFact[] = [];
  for (const row of rows) {
    if (row.expiresAt === null) continue;
    const key = `${row.characterId}:${row.groupKey}`;
    const expiresAt = row.expiresAt;
    // Seules les annonces de la fin de recharge actuelle comptent : une relance remet tout à zéro.
    const mark: CooldownNotices[string] = {};
    for (const kind of KINDS) if (previous?.[key]?.[kind] === expiresAt) mark[kind] = expiresAt;
    const state = stateOf(row, nowMs, soonSeconds);
    const seconds = Math.round(Math.abs(nowMs - Date.parse(expiresAt)) / 1000);
    const announce = announced(row);
    if (AVAILABLE.has(state)) {
      if (announce && mark.ready !== expiresAt) ready.push(factOf(row, state));
      if (announce && seconds >= IDLE_SECONDS && mark.idle !== expiresAt) idle.push(factOf(row, state, seconds));
      mark.ready = expiresAt;
      if (seconds >= IDLE_SECONDS) mark.idle = expiresAt;
      // Plus jamais « bientôt » pour cette recharge.
      mark.soon = expiresAt;
    } else if (state === "soon") {
      if (announce && mark.soon !== expiresAt) soon.push(factOf(row, state, seconds));
      mark.soon = expiresAt;
    }
    if (Object.keys(mark).length > 0) notices[key] = mark;
  }
  if (previous === null) return { events: [], notices };
  const events: NotificationEvent[] = [];
  if (wanted.has("cooldownSoon") && soon.length > 0) events.push(cooldownSoonEvent(soon));
  if (wanted.has("cooldownReady") && ready.length > 0) events.push(cooldownReadyEvent(ready));
  if (wanted.has("cooldownIdle") && idle.length > 0) events.push(cooldownIdleEvent(idle));
  return { events, notices };
}

const timeFormat = new Intl.DateTimeFormat("fr-BE", { timeZone: PLAYER_TIME_ZONE, hour: "2-digit", minute: "2-digit" });

/** « à 19:11 » le jour même, « demain à 07:00 » sinon. */
function when(expiresAt: string, today: string): string {
  const time = timeFormat.format(new Date(expiresAt));
  return brusselsDay(expiresAt) === today ? `à ${time}` : `demain à ${time}`;
}

/**
 * Résumé du matin, une fois par jour à partir de COOLDOWN_DIGEST_HOUR h : cooldowns disponibles et
 * ceux qui le seront dans les 24 heures. Rien à signaler : rien n'est envoyé. `day` : jour traité,
 * envoyé ou non.
 */
export function cooldownDigest(
  rows: readonly CooldownRow[],
  now: Date,
  soonSeconds: number,
  lastDigest: string | null,
  wanted: boolean,
): { event: NotificationEvent | null; day: string | null } {
  const today = brusselsDay(now);
  if (lastDigest === today) return { event: null, day: today };
  if (now.getTime() < brusselsMidnight(today).getTime() + COOLDOWN_DIGEST_HOUR * HOUR) return { event: null, day: lastDigest };
  if (!wanted) return { event: null, day: today };
  const nowMs = now.getTime();
  const available: CooldownFact[] = [];
  const coming: CooldownFact[] = [];
  for (const row of rows) {
    if (row.expiresAt === null) continue;
    const state = stateOf(row, nowMs, soonSeconds);
    const remaining = Date.parse(row.expiresAt) - nowMs;
    if (AVAILABLE.has(state)) available.push(factOf(row, state));
    else if ((state === "soon" || state === "cooldown") && remaining <= 24 * HOUR) coming.push(factOf(row, state, Math.round(remaining / 1000)));
  }
  if (available.length === 0 && coming.length === 0) return { event: null, day: today };
  coming.sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  const parts = [
    available.length === 0
      ? "aucun disponible"
      : `${available.length} disponible${plural(available.length)} (${available
          .map((fact) => `${fact.cooldown} pour ${fact.character}${caveat(fact) ? `, ${caveat(fact)}` : ""}`)
          .join(" ; ")})`,
    coming.length === 0
      ? "aucun autre dans les 24 heures"
      : `${coming.length} dans les 24 heures (${coming.map((fact) => `${fact.cooldown} pour ${fact.character} ${when(fact.expiresAt, today)}`).join(" ; ")})`,
  ];
  const profit = available.reduce((sum, fact) => sum + Math.max(0, fact.profitCopper ?? 0), 0);
  return {
    event: {
      key: "cooldownDaily",
      event: "cooldown.daily",
      text: `Cooldowns de métier ce matin : ${parts.join(", ")}.${profit > 0 ? ` Bénéfice disponible estimé : ${formatMoney(profit)}.` : ""}`,
      data: { day: today, available, coming, profitCopper: profit },
    },
    day: today,
  };
}
