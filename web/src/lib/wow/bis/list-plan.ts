import type { BisList, BisLists, ListItem, ListSlot } from "./lists";
import { type BisCounts, type BisStatus, countStatus, isOwned, type StatusInput, statusReader } from "./plan";
import { type ItemSource, itemSource, type Place, placeTones } from "./sources";

// Une liste de wowtbc.gg (BiS d'un palier, pré-BiS) vue depuis un personnage : à chaque emplacement
// l'objet conseillé pour sa faction, où il est, d'où il vient, et ce que ses donjons et raids
// rapportent. Fonctions pures.

export type ListEntry = { itemId: number; item: ListItem | undefined; delta: number | null; status: BisStatus; source: ItemSource };

export type ListRow = {
  slot: ListSlot;
  label: string;
  /** L'objet conseillé ; null pour une main gauche facultative. */
  pick: ListEntry | null;
  /** Quand l'objet conseillé est à obtenir : le mieux classé que le personnage a déjà ou peut recevoir. */
  owned: ListEntry | null;
  others: ListEntry[];
};

/** Un donjon, un raid ou une zone, et les objets conseillés qui en viennent. */
export type PlaceGroup = { place: Place; tone: number | null; entries: { label: string; entry: ListEntry }[] };

export type ListPlan = {
  rows: ListRow[];
  counts: BisCounts;
  /** Lieux des objets conseillés, les plus fournis d'abord. */
  groups: PlaceGroup[];
  /** Objets conseillés qui ne viennent d'aucun lieu : artisanat, quêtes, réputations, marchands. */
  elsewhere: { label: string; entry: ListEntry }[];
  tones: ReadonlyMap<string, number>;
};

const LABELS: Readonly<Record<string, string>> = {
  head: "Tête",
  neck: "Cou",
  shoulder: "Épaules",
  back: "Dos",
  chest: "Torse",
  wrist: "Poignets",
  hands: "Mains",
  waist: "Taille",
  legs: "Jambes",
  feet: "Pieds",
  "finger 1": "Anneau 1",
  "finger 2": "Anneau 2",
  "trinket 1": "Bijou 1",
  "trinket 2": "Bijou 2",
  weapon: "Arme",
  "off hand": "Main gauche",
  ranged: "À distance",
};
const WAND_CLASSES = new Set(["MAGE", "PRIEST", "WARLOCK"]);
const RELIC_CLASSES = new Set(["PALADIN", "DRUID", "SHAMAN"]);

function rowLabel(slotId: string, pick: ListEntry | null, classToken: string): string {
  if (slotId === "weapon" && pick?.item?.twoHand) return "Arme à deux mains";
  if (slotId === "ranged" && WAND_CLASSES.has(classToken)) return "Baguette";
  if (slotId === "ranged" && RELIC_CLASSES.has(classToken)) return "Relique";
  return LABELS[slotId] ?? slotId;
}

/** Liste demandée, sinon la première qui existe parmi : le dernier palier de raid. */
export const pickList = (lists: BisLists, id: string | null): BisList => lists.lists.find((list) => list.id === id) ?? lists.lists[lists.lists.length - 1];

export function planList(input: StatusInput & { lists: BisLists; list: BisList }): ListPlan {
  const { lists, list, character } = input;
  const statusOf = statusReader(input);
  const entryOf = (itemId: number, delta: number | null): ListEntry => {
    const item = lists.items[String(itemId)];
    return { itemId, item, delta, status: statusOf(itemId), source: itemSource(item) };
  };
  // L'objet de l'autre faction (quête, réputation) est inaccessible au personnage, sauf s'il l'a déjà.
  const reachable = (entry: ListEntry) => entry.source.side === null || character.faction === null || entry.source.side === character.faction || isOwned(entry.status);

  const counts: BisCounts = { picks: 0, equipped: 0, held: 0, transfer: 0, missing: 0 };
  // Un anneau ou un bijou n'est proposé qu'à l'une de ses deux places.
  const picked = new Set<number>();
  const drafts = list.slots.flatMap((slot) => {
    const entries = slot.options.map((option) => entryOf(option.itemId, option.delta)).filter(reachable);
    const pick = slot.optional ? null : (entries.find((entry) => !picked.has(entry.itemId)) ?? null);
    if (entries.length === 0 || (!slot.optional && pick === null)) return [];
    if (pick) {
      picked.add(pick.itemId);
      countStatus(counts, pick.status);
    }
    return [{ slot, pick, entries }];
  });
  const rows = drafts.map(({ slot, pick, entries }): ListRow => {
    const owned = pick && !isOwned(pick.status) ? (entries.find((entry) => isOwned(entry.status) && !picked.has(entry.itemId)) ?? null) : null;
    if (owned) picked.add(owned.itemId);
    return { slot, label: rowLabel(slot.id, pick, character.classToken), pick, owned, others: entries.filter((entry) => entry !== pick && entry !== owned && entry.itemId !== pick?.itemId) };
  });

  const byPlace = new Map<string, PlaceGroup>();
  const elsewhere: ListPlan["elsewhere"] = [];
  for (const { label, pick } of rows) {
    if (!pick) continue;
    const { place } = pick.source;
    if (!place) {
      elsewhere.push({ label, entry: pick });
      continue;
    }
    const group = byPlace.get(place.key) ?? { place, tone: null, entries: [] };
    group.entries.push({ label, entry: pick });
    byPlace.set(place.key, group);
  }
  const groups = [...byPlace.values()].sort((a, b) => b.entries.length - a.entries.length || a.place.label.localeCompare(b.place.label, "fr"));
  const tones = placeTones(groups.map((group) => ({ place: group.place, count: group.entries.length })));
  for (const group of groups) group.tone = tones.get(group.place.key) ?? null;
  return { rows, counts, groups, elsewhere, tones };
}
