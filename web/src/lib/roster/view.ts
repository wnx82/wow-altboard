import type { Rest } from "@/lib/wow/rest";
import { HERITAGE_PROFESSIONS, HERITAGE_RANK, professionLabel, ROSTER_COOLDOWNS } from "./catalog";

// Vue de la page Personnages : pour chaque compte, les emplacements du plan (remplis ou à créer) et
// les personnages hors plan ; puis les points d'héritage et les cooldowns visés. Calcul pur, à
// partir de ce que la page a lu.

export type RosterSlotRecord = { id: number; accountId: number; position: number; classToken: string; professions: number[]; characterId: number | null };
export type RosterHeritageRecord = { accountId: number; skillLine: number; slotId: number | null; checkedAt: Date | null };
export type RosterAccountRecord = { id: number; label: string; featured: boolean };
export type RosterCharacterRecord = {
  id: number;
  name: string;
  realm: string;
  class: string | null;
  level: number | null;
  /** Repos estimé ; absent quand l'appelant ne l'affiche pas. */
  rest?: Rest | null;
  hidden: boolean;
  accountId: number;
  professions: { skillLine: number; name: string; rank: number | null; maxRank: number | null; isPrimary: boolean }[];
};
/** Cooldown relevé d'un personnage : sorts lancés ou connus (objet en négatif). */
export type RosterCooldownRecord = { accountId: number; characterId: number; spells: readonly number[] };

export type RosterCharacter = {
  id: number;
  name: string;
  realm: string;
  classToken: string | null;
  level: number | null;
  rest: Rest | null;
  hidden: boolean;
  professions: { skillLine: number; name: string; rank: number | null; maxRank: number | null }[];
};

/** planned : emplacement à créer ; learned : le personnage l'a ; missing : le personnage ne l'a pas (encore). */
export type SlotProfession = { skillLine: number; name: string; rank: number | null; maxRank: number | null; status: "planned" | "learned" | "missing" };

export type SlotRow = {
  kind: "slot";
  slotId: number;
  number: number;
  classToken: string;
  professions: SlotProfession[];
  character: RosterCharacter | null;
  /** Personnage de la classe, libre, proposé pour le lien. */
  suggestion: RosterCharacter | null;
  /** Métiers principaux du personnage absents du plan. */
  offPlan: { skillLine: number; name: string; rank: number | null }[];
  /** Paliers d'héritage confiés à cet emplacement, et s'ils sont atteints. */
  heritage: { skillLine: number; done: boolean }[];
  /** Points d'héritage que cet emplacement rapportera encore : ses métiers de production désignés, pas encore à 150 sur le compte. */
  heritageGain: number;
  /** Personnages qu'on peut lier : de la classe, libres, ou celui déjà lié. */
  linkOptions: { id: number; name: string; level: number | null }[];
};

export type UnplannedRow = { kind: "unplanned"; character: RosterCharacter };

export type HeritageEntry = {
  skillLine: number;
  name: string;
  /** Emplacement désigné : choisi, sinon le premier du plan qui prévoit le métier. */
  slot: { slotId: number; number: number; classToken: string; character: { id: number; name: string } | null } | null;
  chosen: boolean;
  /** Niveau du métier chez le personnage désigné. */
  rank: number | null;
  /** Meilleur niveau du métier sur le compte. */
  best: { characterId: number; name: string; rank: number } | null;
  /** sync : un personnage du compte a 150 ou plus ; manual : coché à la main. */
  done: "sync" | "manual" | null;
  checkedAt: string | null;
  options: { slotId: number; label: string }[];
};

export type RosterAccount = {
  id: number;
  label: string;
  featured: boolean;
  rows: (SlotRow | UnplannedRow)[];
  slots: number;
  created: number;
  toCreate: number;
  unplanned: number;
  suggestions: number;
  /** Null sans plan : les points d'héritage ne sont suivis que pour un compte planifié. gain : points que le plan rapportera encore. */
  heritage: { entries: HeritageEntry[]; points: number; max: number; gain: number } | null;
};

export type CooldownProjection = {
  key: string;
  label: string;
  skillLine: number;
  requirement: string;
  perAccount: { accountId: number; planned: number; active: number }[];
  planned: number;
  active: number;
};

export type RosterView = {
  accounts: RosterAccount[];
  /** Comptes qui ont un plan, dans l'ordre de la page. */
  planned: { id: number; label: string }[];
  heritage: { points: number; max: number; remaining: number };
  cooldowns: CooldownProjection[];
};

const collator = new Intl.Collator("fr", { sensitivity: "base" });

function toCharacter(record: RosterCharacterRecord): RosterCharacter {
  return {
    id: record.id,
    name: record.name,
    realm: record.realm,
    classToken: record.class,
    level: record.level,
    rest: record.rest ?? null,
    hidden: record.hidden,
    professions: record.professions.filter((profession) => profession.isPrimary).map(({ skillLine, name, rank, maxRank }) => ({ skillLine, name, rank, maxRank })),
  };
}

/** Plus haut niveau d'abord, puis par nom. */
const byLevel = (a: RosterCharacterRecord, b: RosterCharacterRecord) => (b.level ?? 0) - (a.level ?? 0) || collator.compare(a.name, b.name);

/**
 * Personnage proposé pour chaque emplacement à créer : même compte, même classe, libre. Les paires
 * qui partagent le plus de métiers passent d'abord, puis l'ordre du plan et le plus haut niveau.
 */
export function suggestLinks(slots: readonly RosterSlotRecord[], characters: readonly RosterCharacterRecord[]): Map<number, number> {
  const linked = new Set(slots.flatMap((slot) => (slot.characterId === null ? [] : [slot.characterId])));
  const free = characters.filter((character) => !linked.has(character.id)).sort(byLevel);
  const pairs: { slot: RosterSlotRecord; character: RosterCharacterRecord; score: number; order: number }[] = [];
  for (const slot of slots) {
    if (slot.characterId !== null) continue;
    free.forEach((character, order) => {
      if (character.accountId !== slot.accountId || character.class !== slot.classToken) return;
      const known = new Set(character.professions.map((profession) => profession.skillLine));
      pairs.push({ slot, character, score: slot.professions.filter((skillLine) => known.has(skillLine)).length, order });
    });
  }
  pairs.sort((a, b) => b.score - a.score || a.slot.position - b.slot.position || a.slot.id - b.slot.id || a.order - b.order);
  const suggestions = new Map<number, number>();
  const taken = new Set<number>();
  for (const { slot, character } of pairs) {
    if (suggestions.has(slot.id) || taken.has(character.id)) continue;
    suggestions.set(slot.id, character.id);
    taken.add(character.id);
  }
  return suggestions;
}

const bySlotOrder = (a: RosterSlotRecord, b: RosterSlotRecord) => a.position - b.position || a.id - b.id;

export function buildRosterView({
  accounts,
  characters,
  slots,
  heritage,
  cooldowns,
}: {
  accounts: readonly RosterAccountRecord[];
  characters: readonly RosterCharacterRecord[];
  slots: readonly RosterSlotRecord[];
  heritage: readonly RosterHeritageRecord[];
  cooldowns: readonly RosterCooldownRecord[];
}): RosterView {
  const suggestions = suggestLinks(slots, characters);
  const characterById = new Map(characters.map((character) => [character.id, character]));
  const linked = new Set(slots.flatMap((slot) => (slot.characterId === null ? [] : [slot.characterId])));
  const suggested = new Set(suggestions.values());
  const heritageOf = new Map(heritage.map((record) => [`${record.accountId}:${record.skillLine}`, record]));

  const shown = accounts
    .filter((account) => slots.some((slot) => slot.accountId === account.id) || characters.some((character) => character.accountId === account.id))
    .sort((a, b) => Number(b.featured) - Number(a.featured) || a.id - b.id);

  const rosterAccounts = shown.map((account): RosterAccount => {
    const accountSlots = slots.filter((slot) => slot.accountId === account.id).sort(bySlotOrder);
    const accountCharacters = characters.filter((character) => character.accountId === account.id);
    const number = new Map(accountSlots.map((slot, index) => [slot.id, index + 1]));
    const slotCharacter = (slot: RosterSlotRecord) => (slot.characterId === null ? undefined : characterById.get(slot.characterId));

    // Points d'héritage : un par métier d'artisanat, atteint dès qu'un personnage du compte a 150.
    const entries = HERITAGE_PROFESSIONS.map((skillLine): HeritageEntry => {
      const record = heritageOf.get(`${account.id}:${skillLine}`);
      const carriers = accountSlots.filter((slot) => slot.professions.includes(skillLine));
      const chosenSlot = record?.slotId != null ? accountSlots.find((slot) => slot.id === record.slotId) : undefined;
      const slot = chosenSlot ?? carriers[0];
      const character = slot ? slotCharacter(slot) : undefined;
      let best: HeritageEntry["best"] = null;
      for (const candidate of accountCharacters) {
        const rank = candidate.professions.find((profession) => profession.skillLine === skillLine)?.rank ?? null;
        if (rank !== null && (best === null || rank > best.rank)) best = { characterId: candidate.id, name: candidate.name, rank };
      }
      const done = best !== null && best.rank >= HERITAGE_RANK ? "sync" : record?.checkedAt ? "manual" : null;
      return {
        skillLine,
        name: professionLabel(skillLine),
        slot: slot
          ? { slotId: slot.id, number: number.get(slot.id)!, classToken: slot.classToken, character: character ? { id: character.id, name: character.name } : null }
          : null,
        chosen: chosenSlot !== undefined,
        rank: character?.professions.find((profession) => profession.skillLine === skillLine)?.rank ?? null,
        best,
        done,
        checkedAt: record?.checkedAt?.toISOString() ?? null,
        options: carriers.map((carrier) => {
          const carried = slotCharacter(carrier);
          return { slotId: carrier.id, label: `n° ${number.get(carrier.id)} · ${carried?.name ?? "à créer"}` };
        }),
      };
    });

    const slotRows = accountSlots.map((slot): SlotRow => {
      const record = slotCharacter(slot);
      const carried = entries.filter((entry) => entry.slot?.slotId === slot.id);
      const character = record ? toCharacter(record) : null;
      const suggestionId = suggestions.get(slot.id);
      const suggestion = suggestionId === undefined ? null : toCharacter(characterById.get(suggestionId)!);
      const professions = slot.professions.map((skillLine): SlotProfession => {
        const known = character?.professions.find((profession) => profession.skillLine === skillLine);
        return {
          skillLine,
          name: known?.name ?? professionLabel(skillLine),
          rank: known?.rank ?? null,
          maxRank: known?.maxRank ?? null,
          status: character === null ? "planned" : known ? "learned" : "missing",
        };
      });
      return {
        kind: "slot",
        slotId: slot.id,
        number: number.get(slot.id)!,
        classToken: slot.classToken,
        professions,
        character,
        suggestion,
        offPlan: (character?.professions ?? [])
          .filter((profession) => !slot.professions.includes(profession.skillLine))
          .map(({ skillLine, name, rank }) => ({ skillLine, name, rank })),
        heritage: carried.map((entry) => ({ skillLine: entry.skillLine, done: entry.done !== null })),
        heritageGain: carried.filter((entry) => entry.done === null).length,
        linkOptions: accountCharacters
          .filter((candidate) => candidate.class === slot.classToken && (!linked.has(candidate.id) || candidate.id === slot.characterId))
          .sort(byLevel)
          .map((candidate) => ({ id: candidate.id, name: candidate.name, level: candidate.level })),
      };
    });

    const unplanned = accountCharacters
      .filter((character) => !linked.has(character.id) && !suggested.has(character.id))
      .sort(byLevel)
      .map((character): UnplannedRow => ({ kind: "unplanned", character: toCharacter(character) }));

    const created = slotRows.filter((row) => row.character !== null).length;
    const points = entries.filter((entry) => entry.done !== null).length;
    return {
      id: account.id,
      label: account.label,
      featured: account.featured,
      rows: [...slotRows, ...unplanned],
      slots: slotRows.length,
      created,
      toCreate: slotRows.length - created,
      unplanned: unplanned.length,
      suggestions: slotRows.filter((row) => row.suggestion !== null).length,
      heritage:
        accountSlots.length > 0
          ? { entries, points, max: HERITAGE_PROFESSIONS.length, gain: slotRows.reduce((total, row) => total + row.heritageGain, 0) }
          : null,
    };
  });

  const planned = rosterAccounts.filter((account) => account.heritage !== null);
  const points = planned.reduce((total, account) => total + account.heritage!.points, 0);
  const max = planned.length * HERITAGE_PROFESSIONS.length;

  const projections = ROSTER_COOLDOWNS.map((cooldown): CooldownProjection => {
    const perAccount = planned.map((account) => {
      const active = new Set(
        cooldowns
          .filter((row) => row.accountId === account.id && row.spells.some((spell) => cooldown.spells.includes(spell)))
          .map((row) => row.characterId),
      );
      return {
        accountId: account.id,
        planned: slots.filter((slot) => slot.accountId === account.id && slot.professions.includes(cooldown.skillLine)).length,
        active: active.size,
      };
    });
    return {
      key: cooldown.key,
      label: cooldown.label,
      skillLine: cooldown.skillLine,
      requirement: cooldown.requirement,
      perAccount,
      planned: perAccount.reduce((total, entry) => total + entry.planned, 0),
      active: perAccount.reduce((total, entry) => total + entry.active, 0),
    };
  });

  return {
    accounts: rosterAccounts,
    planned: planned.map((account) => ({ id: account.id, label: account.label })),
    heritage: { points, max, remaining: max - points },
    cooldowns: projections,
  };
}
