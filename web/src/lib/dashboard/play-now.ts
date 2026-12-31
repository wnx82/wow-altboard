import type { ChecklistItem } from "@/lib/checklists/store";
import { stateOf } from "@/lib/professions/view";
import type { CooldownRow } from "@/lib/professions/board";
import type { CooldownState } from "@/lib/professions/engine";
import { estimateRest, formatRest, REST_CAP } from "@/lib/wow/rest";
import { expiryFlag } from "./inventory-view";
import type { CharacterListItem } from "./queries";
import { FULL_BAGS_FREE_SLOTS, type WatchFacts } from "./watch";

// Bloc « Qui jouer maintenant » de l'accueil : les personnages à connecter en premier, chacun avec ses
// raisons. Chaque raison pèse un nombre de points fixe ; le total classe les personnages. Calcul pur, à
// partir de données déjà chargées pour les autres blocs.

/** Personnages montrés. */
export const PLAY_NOW_SHOWN = 6;
/** En dessous, un personnage n'est pas proposé : des sacs pleins seuls ne valent pas une connexion. */
export const PLAY_NOW_MIN_SCORE = 12;
/**
 * En dessous de ce niveau, le repos ne compte pas : les personnages de stockage, jamais joués, sont
 * toujours au maximum. Même seuil pour la notification du repos plein.
 */
export const REST_MIN_LEVEL = 10;
/** Repos à partir duquel jouer ce personnage rapporte nettement plus. */
export const REST_WORTH_PERCENT = 75;
/** La remise à zéro hebdomadaire approche : ce qui reste à faire devient pressant. */
const WEEKLY_SOON_MS = 24 * 3_600_000;

export const PLAY_REASON_KINDS = ["cooldown", "rest", "mail", "checklist", "bags"] as const;
export type PlayReasonKind = (typeof PLAY_REASON_KINDS)[number];

export type PlayReason = {
  kind: PlayReasonKind;
  text: string;
  tone: "ok" | "warn" | "gold" | "info" | "muted";
  href: string;
  points: number;
};

export type PlaySuggestion = {
  character: Pick<CharacterListItem, "id" | "name" | "class" | "level" | "account" | "machines">;
  /** De la plus lourde à la plus légère. */
  reasons: PlayReason[];
  score: number;
};

/**
 * Points d'un cooldown lançable, selon la certitude de son état ; un cooldown suivi compte double. Un cooldown
 * suivi probable passe ainsi devant une transmutation d'une heure, prête presque tout le temps.
 */
const COOLDOWN_POINTS: Partial<Record<CooldownState, number>> = { ready: 20, estimated: 14, likely: 11, missing: 6 };
const COOLDOWN_TEXT: Partial<Record<CooldownState, string>> = {
  ready: "disponible",
  estimated: "sans doute disponible",
  likely: "probablement disponible",
  missing: "disponible, composants manquants",
};

export type PlayNowInput = {
  characters: readonly CharacterListItem[];
  facts: ReadonlyMap<number, WatchFacts>;
  cooldowns: readonly CooldownRow[];
  soonSeconds: number;
  /** Sorts suivis (Paramètres). */
  watchedSpells: readonly number[];
  checklist: readonly ChecklistItem[];
  weeklyResetAt: Date;
};

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

export function playNow(input: PlayNowInput, now: Date): PlaySuggestion[] {
  const nowMs = now.getTime();
  const watched = new Set(input.watchedSpells);
  const rowsOf = Map.groupBy(input.cooldowns, (row) => row.characterId);
  const suggestions: PlaySuggestion[] = [];

  for (const character of input.characters) {
    if (character.hidden) continue;
    const reasons: PlayReason[] = [];
    const sheet = `/characters/${character.id}`;

    const ready = (rowsOf.get(character.id) ?? [])
      .map((row) => {
        const state = stateOf(row, nowMs, input.soonSeconds);
        const followed = row.spells.some((spell) => watched.has(spell));
        return { row, state, followed, points: (COOLDOWN_POINTS[state] ?? 0) * (followed ? 2 : 1) };
      })
      .filter((entry) => entry.points > 0)
      .sort((a, b) => b.points - a.points || (b.row.profitCopper ?? 0) - (a.row.profitCopper ?? 0));
    if (ready.length > 0) {
      const [first, ...others] = ready;
      reasons.push({
        kind: "cooldown",
        text: `${first.row.groupLabel} ${COOLDOWN_TEXT[first.state]}${others.length > 0 ? ` et ${plural(others.length, "autre cooldown", "autres cooldowns")}` : ""}`,
        tone: first.state === "ready" ? "ok" : "muted",
        href: "/production",
        // Le premier compte entier, les suivants à peine : dix transmutations ne valent pas dix connexions.
        points: first.points + Math.min(6, others.length * 2),
      });
    }

    const rest = (character.level ?? 0) >= REST_MIN_LEVEL ? estimateRest(character, now) : null;
    if (rest && rest.percent >= REST_WORTH_PERCENT) {
      const full = rest.percent >= REST_CAP;
      reasons.push({
        kind: "rest",
        text: full ? "Repos plein, plus rien à gagner en attendant" : `Repos ${formatRest(rest)}`,
        tone: full ? "gold" : "info",
        href: sheet,
        points: full ? 30 : 10 + Math.round((rest.percent / REST_CAP) * 15),
      });
    }

    const fact = input.facts.get(character.id);
    const mail = fact?.mail ? expiryFlag(fact.mail.nextExpiry, now) : null;
    if (fact?.mail && mail?.tone === "soon") {
      const urgent = fact.mail.nextExpiry.getTime() - nowMs <= 24 * 3_600_000;
      reasons.push({
        kind: "mail",
        text: `Courrier : ${plural(fact.mail.items, "objet expire", "objets expirent")} ${mail.text === "< 1 h" ? "dans moins d'une heure" : `dans ${mail.text}`}`,
        tone: "warn",
        href: `/inventory?perso=${character.id}&bientot=1`,
        points: urgent ? 45 : 25,
      });
    }

    const open = input.checklist.filter((item) => item.members.some((member) => member.characterId === character.id && !member.done));
    const daily = open.filter((item) => item.period === "daily").length;
    const weekly = open.length - daily;
    const weeklySoon = input.weeklyResetAt.getTime() - nowMs <= WEEKLY_SOON_MS;
    if (daily > 0 || weekly > 0) {
      reasons.push({
        kind: "checklist",
        text: `À faire : ${[daily > 0 && `${plural(daily, "tâche", "tâches")} du jour`, weekly > 0 && `${plural(weekly, "tâche", "tâches")} de la semaine`].filter(Boolean).join(", ")}`,
        tone: weekly > 0 && weeklySoon ? "warn" : "info",
        href: "/checklists",
        points: (daily > 0 ? 18 : 0) + (weekly > 0 ? (weeklySoon ? 18 : 6) : 0),
      });
    }

    if (fact?.bagSlotsTotal && fact.bagSlotsUsed !== null) {
      const free = Math.max(0, fact.bagSlotsTotal - fact.bagSlotsUsed);
      if (free <= FULL_BAGS_FREE_SLOTS) {
        reasons.push({ kind: "bags", text: free === 0 ? "Sacs pleins" : `Sacs : ${plural(free, "place libre", "places libres")}`, tone: "muted", href: `${sheet}#inventory`, points: 5 });
      }
    }

    const score = reasons.reduce((total, reason) => total + reason.points, 0);
    if (score < PLAY_NOW_MIN_SCORE) continue;
    const { id, name, class: characterClass, level, account, machines } = character;
    suggestions.push({ character: { id, name, class: characterClass, level, account, machines }, reasons: reasons.sort((a, b) => b.points - a.points), score });
  }

  return suggestions.sort((a, b) => b.score - a.score || (b.character.level ?? 0) - (a.character.level ?? 0) || a.character.name.localeCompare(b.character.name, "fr"));
}
