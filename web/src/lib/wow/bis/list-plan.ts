import type { BisList, BisLists, ListItem, ListSlot } from "./lists";
import { type BisCounts, type BisStatus, countStatus, isOwned, type StatusInput, statusReader } from "./plan";
import { type ItemSource, itemSource, type Place, placeTones } from "./sources";

// Une liste de wowtbc.gg (BiS d'un palier, pré-BiS) vue depuis un personnage : à chaque emplacement
// l'objet retenu (celui que l'utilisateur a choisi, sinon le conseillé pour sa faction), où il est, d'où
// il vient, et ce que ses donjons et raids rapportent. Fonctions pures.

export type ListEntry = { itemId: number; item: ListItem | undefined; delta: number | null; status: BisStatus; source: ItemSource };

export type ListRow = {
  slot: ListSlot;
  label: string;
  /** L'objet retenu ; null quand la place reste vide (empty dit pourquoi). */
  pick: ListEntry | null;
  /** L'objet vient d'un choix de l'utilisateur. */
  chosen: boolean;
  /** Place vide : arme tenue à deux mains, ou seul objet de la place déjà retenu à la place jumelle. */
  empty: "deux-mains" | "jumelle" | null;
  /** Quand l'objet retenu est à obtenir : le mieux classé que le personnage a déjà ou peut recevoir. */
  owned: ListEntry | null;
  /** Toutes les possibilités, dans l'ordre de la liste, l'objet retenu compris. */
  options: ListEntry[];
};

/** Choix de l'utilisateur par emplacement (« finger 2 ») ; un objet que la liste ne cite plus est ignoré. */
export type ListChoices = Readonly<Record<string, { itemId: number | null; enchantId: number | null }>>;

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

/** Le même changement que celui du serveur, montré sans attendre : un anneau ou un bijou choisi quitte sa place jumelle. */
export function applyChoice(choices: ListChoices, slot: string, change: { itemId: number | null } | { enchantId: number | null }): ListChoices {
  const next: Record<string, ListChoices[string]> = { ...choices, [slot]: { ...(choices[slot] ?? { itemId: null, enchantId: null }), ...change } };
  if ("itemId" in change && change.itemId !== null && /[12]$/.test(slot)) {
    for (const [other, choice] of Object.entries(next)) {
      if (other !== slot && other.slice(0, -1) === slot.slice(0, -1) && choice.itemId === change.itemId) next[other] = { ...choice, itemId: null };
    }
  }
  return next;
}

/** Liste demandée, sinon la première qui existe parmi : le dernier palier de raid. */
export const pickList = (lists: BisLists, id: string | null): BisList => lists.lists.find((list) => list.id === id) ?? lists.lists[lists.lists.length - 1];

export function planList(input: StatusInput & { lists: BisLists; list: BisList; choices?: ListChoices }): ListPlan {
  const { lists, list, character, choices = {} } = input;
  const statusOf = statusReader(input);
  const entryOf = (itemId: number, delta: number | null): ListEntry => {
    const item = lists.items[String(itemId)];
    return { itemId, item, delta, status: statusOf(itemId), source: itemSource(item) };
  };
  // L'objet de l'autre faction (quête, réputation) est inaccessible au personnage, sauf s'il l'a déjà.
  const reachable = (entry: ListEntry) => entry.source.side === null || character.faction === null || entry.source.side === character.faction || isOwned(entry.status);

  const counts: BisCounts = { picks: 0, equipped: 0, held: 0, transfer: 0, missing: 0 };
  const places = list.slots.flatMap((slot) => {
    // Un objet cité deux fois par la liste ne se propose qu'une fois, à son meilleur rang.
    const unique = slot.options.filter((option, index, all) => all.findIndex((other) => other.itemId === option.itemId) === index);
    const options = unique.map((option) => entryOf(option.itemId, option.delta)).filter(reachable);
    const wanted = choices[slot.id]?.itemId ?? null;
    return options.length === 0 ? [] : [{ slot, options, choice: options.find((entry) => entry.itemId === wanted) ?? null }];
  });
  // Un anneau ou un bijou n'est proposé qu'à l'une de ses deux places ; un objet choisi est réservé à la sienne.
  const reserved = new Set(places.flatMap(({ choice }) => (choice ? [choice.itemId] : [])));
  const picked = new Set<number>();
  const weapon = places.find(({ slot }) => slot.id === "weapon");
  const drafts = places.map(({ slot, options, choice }) => {
    const free = () => options.find((entry) => !picked.has(entry.itemId) && !reserved.has(entry.itemId)) ?? null;
    let pick = choice ?? free();
    let empty: ListRow["empty"] = pick === null ? "jumelle" : null;
    if (slot.id === "off hand") {
      // L'arme retenue décide : tenue à deux mains, elle vide la main gauche ; à une main, elle la rend.
      const main = weapon && (weapon.choice ?? weapon.options[0]);
      if (main?.item?.twoHand || (slot.optional && !weapon?.choice)) [pick, empty] = [null, "deux-mains"];
    }
    if (pick) {
      picked.add(pick.itemId);
      countStatus(counts, pick.status);
    }
    return { slot, options, pick, empty, chosen: pick !== null && pick === choice };
  });
  const rows = drafts.map(({ slot, options, pick, empty, chosen }): ListRow => {
    const owned = pick && !isOwned(pick.status) ? (options.find((entry) => isOwned(entry.status) && !picked.has(entry.itemId)) ?? null) : null;
    if (owned) picked.add(owned.itemId);
    return { slot, label: rowLabel(slot.id, pick, character.classToken), pick, chosen, empty, owned, options };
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
