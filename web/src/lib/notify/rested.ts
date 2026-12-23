import { eq } from "drizzle-orm";
import type { DatabaseOrTransaction } from "@/db/client";
import { appSettings } from "@/db/schema";
import { REST_MIN_LEVEL } from "@/lib/dashboard/play-now";
import type { CharacterListItem } from "@/lib/dashboard/queries";
import { MAX_LEVEL } from "@/lib/wow/format";
import { estimateRest, REST_CAP } from "@/lib/wow/rest";
import type { NotificationEvent } from "./events";

// Repos plein : un personnage qui atteint 150 % n'en gagne plus tant qu'il n'est pas joué. Le repos hors
// jeu est estimé (lib/wow/rest.ts) : l'annonce part dès que le maximum est possible, et dit quand il
// suppose une auberge. Une fois par repos : le personnage doit repasser sous le maximum pour être annoncé
// de nouveau.

type Restable = Pick<CharacterListItem, "id" | "name" | "level" | "xpMax" | "restedXp" | "zone" | "sourceLastSeenAt" | "hidden" | "account">;

/** Personnages concernés : du niveau 10, sous lequel ce sont surtout des personnages de stockage, au 59. */
export const canAnnounceRest = (character: Pick<Restable, "level" | "hidden">): boolean =>
  !character.hidden && character.level !== null && character.level >= REST_MIN_LEVEL && character.level < MAX_LEVEL;

export type RestedFact = {
  characterId: number;
  character: string;
  level: number;
  account: string;
  zone: string | null;
  /** Faux : seulement s'il s'est déconnecté dans une auberge. */
  certain: boolean;
  sourceLastSeenAt: string;
};

export function restedEvent(facts: readonly RestedFact[]): NotificationEvent {
  const caveat = (fact: RestedFact) => (fact.certain ? "" : " (s'il est dans une auberge)");
  const text =
    facts.length === 1
      ? `${facts[0].character}, niveau ${facts[0].level}, a son repos plein${caveat(facts[0])} : le jouer rapporte double, attendre ne rapporte plus rien.`
      : `${facts.length} personnages ont leur repos plein : ${facts.map((fact) => `${fact.character} niveau ${fact.level}${caveat(fact)}`).join(", ")}.`;
  return { key: "rested", event: "character.rested", text, data: { restPercent: REST_CAP, characters: facts } };
}

/**
 * `previous` null : premier relevé, l'état prend les valeurs du moment et rien n'est annoncé. `muted` :
 * personnages dont l'annonce est coupée ; leur état avance quand même, si bien que la rétablir
 * n'annonce rien du passé.
 */
export function restedNotifications(
  characters: readonly Restable[],
  previous: readonly number[] | null,
  muted: readonly number[],
  now: Date,
): { event: NotificationEvent | null; rested: number[] } {
  const rested: number[] = [];
  const facts: RestedFact[] = [];
  for (const character of characters) {
    if (!canAnnounceRest(character)) continue;
    const rest = estimateRest(character, now);
    if (rest === null || rest.high < REST_CAP) continue;
    rested.push(character.id);
    if (previous === null || previous.includes(character.id) || muted.includes(character.id)) continue;
    facts.push({
      characterId: character.id,
      character: character.name,
      level: character.level!,
      account: character.account.label,
      zone: character.zone,
      certain: rest.low >= REST_CAP,
      sourceLastSeenAt: character.sourceLastSeenAt,
    });
  }
  return { event: facts.length > 0 ? restedEvent(facts) : null, rested: rested.sort((a, b) => a - b) };
}

export async function readRestMuted(db: DatabaseOrTransaction): Promise<number[]> {
  const [row] = await db.select({ muted: appSettings.restAlertMuted }).from(appSettings).where(eq(appSettings.id, 1));
  return row?.muted ?? [];
}

const MAX_MUTED = 1_000;

/** Identifiants de personnage lus dans un formulaire : entiers positifs, sans doublon. */
export function parseCharacterIds(values: readonly unknown[]): number[] {
  const ids = values.filter((value): value is string => typeof value === "string" && /^[1-9]\d{0,14}$/.test(value)).map(Number);
  return [...new Set(ids)].slice(0, MAX_MUTED);
}

/**
 * Coupe l'annonce des personnages proposés (`shown`) et non cochés (`announced`). Un personnage coupé
 * que la page ne proposait pas (masqué, niveau 60) le reste.
 */
export async function writeRestMuted(db: DatabaseOrTransaction, shown: readonly number[], announced: readonly number[], now: Date): Promise<number[]> {
  const kept = (await readRestMuted(db)).filter((id) => !shown.includes(id));
  const muted = [...new Set([...kept, ...shown.filter((id) => !announced.includes(id))])].sort((a, b) => a - b).slice(0, MAX_MUTED);
  const set = { restAlertMuted: muted.length === 0 ? null : muted, updatedAt: now };
  await db
    .insert(appSettings)
    .values({ id: 1, ...set })
    .onConflictDoUpdate({ target: appSettings.id, set });
  return muted;
}
