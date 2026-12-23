import { and, between, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "@/db/client";
import * as t from "@/db/schema";
import { fromUnix } from "./helpers";
import type { AccountPayload } from "./schema";

// Cooldowns de métier relevés par Craft Tracker (voir docs/CRAFTTRACKER-DATA-MODEL.md). L'addon ne
// garde que l'état courant ; le serveur en tire l'historique : chaque fin de recharge distincte d'un
// groupe est une utilisation. Idempotent : le même fichier reçu de nouveau ne change rien, et un
// fichier plus ancien ne peut pas effacer une recharge plus récente.

/** Deux relevés d'une même utilisation diffèrent d'une seconde ou deux (arrondi de l'addon). */
export const USE_TOLERANCE_SECONDS = 600;

/** Une recharge de métier dure quelques jours au plus : au-delà, l'heure de fin est aberrante. */
export const MAX_FUTURE_SECONDS = 30 * 86_400;

/**
 * 2^32 millisecondes, arrondies à la seconde. Le jeu mesure les recharges sur le temps écoulé depuis
 * le démarrage du PC : une recharge commencée avant le dernier démarrage a un début « négatif » qui
 * déborde sur 32 bits, et Craft Tracker en tire une fin 49,7 jours trop tard (constaté le 2026-12-02 :
 * étoffe lunaire annoncée dans 52,8 jours au lieu de 3,1).
 */
export const CLOCK_WRAP_SECONDS = 4_294_967;

/**
 * Fin de recharge corrigée du débordement d'horloge : une fin à plus de 30 jours de l'écriture du
 * fichier, mais à moins de 30 jours une fois les 2^32 ms retirées, l'a subi. Toute autre fin est rendue
 * telle quelle (une fin aberrante reste écartée ensuite).
 */
export function unwrapExpires(expires: number, fileSeconds: number): number {
  const gap = expires - fileSeconds;
  return gap > MAX_FUTURE_SECONDS && gap <= CLOCK_WRAP_SECONDS + MAX_FUTURE_SECONDS ? expires - CLOCK_WRAP_SECONDS : expires;
}

/**
 * Identifiant rangé dans spell_id : le sort, ou l'opposé de l'identifiant de l'objet pour un cooldown
 * d'objet (le tamis à sel, Craft Tracker 2.1.0). Sorts et objets ne se confondent jamais, et aucune
 * recette ne correspond à un identifiant négatif.
 */
export const cooldownSourceId = (cooldown: { spellId?: number; itemId?: number }): number => cooldown.spellId ?? -cooldown.itemId!;

export type CooldownCounters = {
  cooldownImports: number;
  cooldownDuplicates: number;
  cooldownEntries: number;
  cooldownUses: number;
};

export const emptyCooldownCounters = (): CooldownCounters => ({ cooldownImports: 0, cooldownDuplicates: 0, cooldownEntries: 0, cooldownUses: 0 });

type Scope = { accountId: number; machineId: number; runId: number; now: Date };

/** Libellé de Craft Tracker comparé sans casse ni espaces superflus : « Transmutation » = « transmutation ». */
export const normalizeLabel = (label: string) => label.trim().replace(/\s+/g, " ").toLocaleLowerCase("fr");

/** spellId : identifiant de source (voir cooldownSourceId), négatif pour un objet. */
type Entry = { characterId: number; label: string; key: string; spellId: number; icon: number | null; expiresAt: Date };

/**
 * Applique le bloc Craft Tracker d'un compte. Renvoie les avertissements du serveur (heures de fin
 * aberrantes), à ranger avec ceux de l'agent.
 */
export async function applyCraftTracker(tx: DatabaseOrTransaction, account: AccountPayload, scope: Scope, counters: CooldownCounters): Promise<string[]> {
  const payload = account.craftTracker;
  if (!payload) return [];
  const observedAt = new Date(payload.file.modifiedAt);
  const fileSeconds = Math.floor(observedAt.getTime() / 1000);
  const limit = scope.now.getTime() + MAX_FUTURE_SECONDS * 1000;

  // Seuls les personnages déjà connus de ce compte (par AltBoard) reçoivent des cooldowns.
  const guids = [...new Set(payload.characters.map((c) => c.guid))];
  const rows =
    guids.length === 0
      ? []
      : await tx
          .select({ id: t.characters.id, guid: t.characters.guid })
          .from(t.characters)
          .where(and(inArray(t.characters.guid, guids), eq(t.characters.accountId, scope.accountId)));
  const ids = new Map(rows.map((row) => [row.guid, row.id]));

  // Cité par le fichier, même sans recharge : l'addon suit ce personnage. Même pour un fichier déjà reçu,
  // et jamais ramené à un fichier plus ancien.
  if (rows.length > 0) {
    await tx
      .update(t.characters)
      .set({ craftTrackerAt: observedAt })
      .where(
        and(
          inArray(
            t.characters.id,
            rows.map((row) => row.id),
          ),
          or(isNull(t.characters.craftTrackerAt), lt(t.characters.craftTrackerAt, observedAt)),
        ),
      );
  }

  let rejected = 0;
  const entries: Entry[] = [];
  for (const character of payload.characters) {
    const characterId = ids.get(character.guid);
    if (characterId === undefined) continue;
    for (const cooldown of character.cooldowns) {
      const expiresAt = fromUnix(unwrapExpires(cooldown.expires, fileSeconds));
      if (expiresAt.getTime() > limit) {
        rejected++;
        continue;
      }
      const label = cooldown.label.trim();
      entries.push({ characterId, label, key: normalizeLabel(label), spellId: cooldownSourceId(cooldown), icon: cooldown.icon ?? null, expiresAt });
    }
  }
  const warnings =
    rejected > 0 ? [`Craft Tracker : ${rejected} fin${rejected > 1 ? "s" : ""} de recharge à plus de 30 jours, ignorée${rejected > 1 ? "s" : ""} (horloge du jeu ?).`] : [];

  const [created] = await tx
    .insert(t.cooldownImports)
    .values({
      accountId: scope.accountId,
      machineId: scope.machineId,
      syncRunId: scope.runId,
      fileHash: payload.file.hash,
      fileModifiedAt: observedAt,
      addonVersion: payload.addonVersion ?? null,
      charactersCount: ids.size,
      cooldownsCount: entries.length,
      usesCreated: 0,
      receivedAt: scope.now,
    })
    .onConflictDoNothing()
    .returning({ id: t.cooldownImports.id });
  if (!created) {
    // Fichier déjà reçu de ce PC pour ce compte : rien de nouveau.
    counters.cooldownDuplicates++;
    return warnings;
  }
  counters.cooldownImports++;
  counters.cooldownEntries += entries.length;
  if (entries.length === 0) return warnings;

  const groupOf = await resolveGroups(tx, entries, scope.now);

  // Pour un personnage et un sort, la fin la plus tardive l'emporte ; à fin égale, le fichier le plus récent.
  const latest = new Map<string, Entry>();
  for (const entry of entries) {
    const key = `${entry.characterId}:${entry.spellId}`;
    const known = latest.get(key);
    if (!known || entry.expiresAt > known.expiresAt) latest.set(key, entry);
  }
  await dropImpossibleEnds(tx, latest, groupOf, observedAt);
  if (latest.size === 0) return warnings;
  await tx
    .insert(t.characterCooldowns)
    .values(
      [...latest.values()].map((entry) => ({
        characterId: entry.characterId,
        spellId: entry.spellId,
        expiresAt: entry.expiresAt,
        observedAt,
        machineId: scope.machineId,
        updatedAt: scope.now,
      })),
    )
    .onConflictDoUpdate({
      target: [t.characterCooldowns.characterId, t.characterCooldowns.spellId],
      set: {
        expiresAt: sql`excluded.expires_at`,
        observedAt: sql`excluded.observed_at`,
        machineId: sql`excluded.machine_id`,
        updatedAt: scope.now,
      },
      setWhere: sql`excluded.expires_at > ${t.characterCooldowns.expiresAt} or (excluded.expires_at = ${t.characterCooldowns.expiresAt} and excluded.observed_at > ${t.characterCooldowns.observedAt})`,
    });

  // Une utilisation par fin de recharge distincte du groupe, à la tolérance près.
  let uses = 0;
  for (const entry of [...latest.values()].sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())) {
    const groupId = groupOf.get(entry.spellId)!;
    const near = await tx
      .select({ id: t.cooldownUses.id })
      .from(t.cooldownUses)
      .innerJoin(t.cooldownSpells, eq(t.cooldownSpells.spellId, t.cooldownUses.spellId))
      .where(
        and(
          eq(t.cooldownUses.characterId, entry.characterId),
          eq(t.cooldownSpells.groupId, groupId),
          between(
            t.cooldownUses.expiresAt,
            new Date(entry.expiresAt.getTime() - USE_TOLERANCE_SECONDS * 1000),
            new Date(entry.expiresAt.getTime() + USE_TOLERANCE_SECONDS * 1000),
          ),
        ),
      )
      .limit(1);
    if (near.length > 0) continue;
    const inserted = await tx
      .insert(t.cooldownUses)
      .values({ characterId: entry.characterId, spellId: entry.spellId, expiresAt: entry.expiresAt, observedAt, machineId: scope.machineId, createdAt: scope.now })
      .onConflictDoNothing()
      .returning({ id: t.cooldownUses.id });
    uses += inserted.length;
  }
  counters.cooldownUses += uses;

  // Durée apprise : la fin d'une recharge moins l'écriture du fichier qui la contient ne dépasse jamais
  // la durée réelle (le fichier est écrit après le craft). Le plus grand écart en est la meilleure borne basse.
  const gaps = new Map<number, number>();
  for (const entry of latest.values()) {
    const gap = Math.floor((entry.expiresAt.getTime() - observedAt.getTime()) / 1000);
    if (gap <= 0 || gap > MAX_FUTURE_SECONDS) continue;
    const groupId = groupOf.get(entry.spellId)!;
    gaps.set(groupId, Math.max(gaps.get(groupId) ?? 0, gap));
  }
  for (const [groupId, gap] of gaps) {
    await tx
      .update(t.cooldownGroups)
      .set({ durationSeconds: sql`greatest(coalesce(${t.cooldownGroups.durationSeconds}, 0), ${gap})`, updatedAt: scope.now })
      .where(and(eq(t.cooldownGroups.id, groupId), sql`coalesce(${t.cooldownGroups.durationSeconds}, 0) < ${gap}`));
  }

  if (uses > 0) await tx.update(t.cooldownImports).set({ usesCreated: uses }).where(eq(t.cooldownImports.id, created.id));
  return warnings;
}

/**
 * Retire de `latest` les fins qu'aucune nouvelle utilisation ne peut expliquer : déjà passées à l'écriture
 * du fichier, plus tardives que la fin connue pour ce personnage et ce sort, mais de moins que la durée
 * apprise (borne basse de la vraie durée). Une nouvelle utilisation commence après la fin connue et
 * finit donc au moins une durée plus tard. Craft Tracker 2.1.1 en produit à chaque fin de combat
 * pendant le temps de recharge global, quand la recette est prête : il prend ce temps pour la recharge
 * de la recette et ramène la fin à « maintenant » (constaté le 2026-12-10 : étoffe lunaire prête
 * depuis 9 h, annoncée de nouveau le soir et comptée deux fois). La fin connue reste, sans nouvelle
 * utilisation ni nouvelle notification. Sans fin connue ou sans durée apprise, rien ne prouve l'erreur :
 * la fin est gardée.
 */
async function dropImpossibleEnds(tx: DatabaseOrTransaction, latest: Map<string, Entry>, groupOf: ReadonlyMap<number, number>, observedAt: Date): Promise<void> {
  const past = [...latest.values()].filter((entry) => entry.expiresAt <= observedAt);
  if (past.length === 0) return;
  const [known, durations] = await Promise.all([
    tx
      .select({ characterId: t.characterCooldowns.characterId, spellId: t.characterCooldowns.spellId, expiresAt: t.characterCooldowns.expiresAt })
      .from(t.characterCooldowns)
      .where(
        and(
          inArray(t.characterCooldowns.characterId, [...new Set(past.map((entry) => entry.characterId))]),
          inArray(t.characterCooldowns.spellId, [...new Set(past.map((entry) => entry.spellId))]),
        ),
      ),
    tx
      .select({ id: t.cooldownGroups.id, duration: t.cooldownGroups.durationSeconds })
      .from(t.cooldownGroups)
      .where(inArray(t.cooldownGroups.id, [...new Set(past.map((entry) => groupOf.get(entry.spellId)!))])),
  ]);
  const knownEnd = new Map(known.map((row) => [`${row.characterId}:${row.spellId}`, row.expiresAt]));
  const durationOf = new Map(durations.map((row) => [row.id, row.duration]));
  for (const entry of past) {
    const key = `${entry.characterId}:${entry.spellId}`;
    const end = knownEnd.get(key);
    const duration = durationOf.get(groupOf.get(entry.spellId)!);
    if (!end || entry.expiresAt <= end || duration == null) continue;
    if ((entry.expiresAt.getTime() - end.getTime()) / 1000 < duration - USE_TOLERANCE_SECONDS) latest.delete(key);
  }
}

/**
 * Groupe de chaque sort. Un sort déjà vu garde son groupe ; sinon le libellé désigne le sien ; sinon un
 * groupe est créé. Un libellé et un sort qui désignent deux groupes différents (client français puis
 * anglais) les fusionnent : les sorts et libellés du second passent au premier. Les états étant gardés
 * par sort, rien d'autre n'est recopié.
 */
async function resolveGroups(tx: DatabaseOrTransaction, entries: readonly Entry[], now: Date): Promise<Map<number, number>> {
  const spellIds = [...new Set(entries.map((e) => e.spellId))];
  const keys = [...new Set(entries.map((e) => e.key))];
  const [spellRows, labelRows] = await Promise.all([
    tx.select({ spellId: t.cooldownSpells.spellId, groupId: t.cooldownSpells.groupId }).from(t.cooldownSpells).where(inArray(t.cooldownSpells.spellId, spellIds)),
    tx.select({ label: t.cooldownGroupLabels.label, groupId: t.cooldownGroupLabels.groupId }).from(t.cooldownGroupLabels).where(inArray(t.cooldownGroupLabels.label, keys)),
  ]);
  const bySpell = new Map(spellRows.map((row) => [row.spellId, row.groupId]));
  const byLabel = new Map(labelRows.map((row) => [row.label, row.groupId]));
  const icons = new Map<number, number>();

  // Ordre stable : deux imports des mêmes données donnent les mêmes groupes.
  const ordered = [...entries].sort((a, b) => a.spellId - b.spellId || a.key.localeCompare(b.key));
  for (const entry of ordered) {
    if (entry.icon !== null) icons.set(entry.spellId, entry.icon);
    const fromSpell = bySpell.get(entry.spellId);
    const fromLabel = byLabel.get(entry.key);
    if (fromSpell !== undefined && fromLabel !== undefined) {
      // Le plus ancien groupe reste : son libellé et son identifiant ne changent pas.
      if (fromSpell !== fromLabel) await mergeGroups(tx, Math.max(fromSpell, fromLabel), Math.min(fromSpell, fromLabel), now, bySpell, byLabel);
      continue;
    }
    if (fromSpell !== undefined) {
      await tx.insert(t.cooldownGroupLabels).values({ label: entry.key, groupId: fromSpell }).onConflictDoNothing();
      byLabel.set(entry.key, fromSpell);
      continue;
    }
    let groupId = fromLabel;
    if (groupId === undefined) {
      const [group] = await tx.insert(t.cooldownGroups).values({ label: entry.label, createdAt: now, updatedAt: now }).returning({ id: t.cooldownGroups.id });
      groupId = group.id;
      await tx.insert(t.cooldownGroupLabels).values({ label: entry.key, groupId });
      byLabel.set(entry.key, groupId);
    }
    await tx.insert(t.cooldownSpells).values({ spellId: entry.spellId, groupId, icon: entry.icon, firstSeenAt: now, lastSeenAt: now }).onConflictDoNothing();
    bySpell.set(entry.spellId, groupId);
  }

  await tx
    .update(t.cooldownSpells)
    .set({ lastSeenAt: now })
    .where(inArray(t.cooldownSpells.spellId, spellIds));
  for (const [spellId, icon] of icons) {
    await tx
      .update(t.cooldownSpells)
      .set({ icon })
      .where(and(eq(t.cooldownSpells.spellId, spellId), sql`${t.cooldownSpells.icon} is distinct from ${icon}`));
  }
  return bySpell;
}

async function mergeGroups(
  tx: DatabaseOrTransaction,
  from: number,
  into: number,
  now: Date,
  bySpell: Map<number, number>,
  byLabel: Map<string, number>,
): Promise<void> {
  await tx.update(t.cooldownSpells).set({ groupId: into }).where(eq(t.cooldownSpells.groupId, from));
  await tx.update(t.cooldownGroupLabels).set({ groupId: into }).where(eq(t.cooldownGroupLabels.groupId, from));
  await tx.execute(sql`
    update ${t.cooldownGroups} set
      duration_seconds = nullif(greatest(coalesce(duration_seconds, 0), coalesce((select duration_seconds from ${t.cooldownGroups} where id = ${from}), 0)), 0),
      updated_at = ${now}
    where id = ${into}
  `);
  await tx.delete(t.cooldownGroups).where(eq(t.cooldownGroups.id, from));
  // Une utilisation vue sous les deux libellés avant la fusion ne compte qu'une fois : la plus ancienne reste.
  await tx.execute(sql`
    delete from ${t.cooldownUses} u
    using ${t.cooldownUses} v, ${t.cooldownSpells} su, ${t.cooldownSpells} sv
    where su.spell_id = u.spell_id and sv.spell_id = v.spell_id
      and su.group_id = ${into} and sv.group_id = ${into}
      and u.character_id = v.character_id and u.id > v.id
      and abs(extract(epoch from (u.expires_at - v.expires_at))) <= ${USE_TOLERANCE_SECONDS}
  `);
  for (const [spellId, groupId] of bySpell) if (groupId === from) bySpell.set(spellId, into);
  for (const [label, groupId] of byLabel) if (groupId === from) byLabel.set(label, into);
}
