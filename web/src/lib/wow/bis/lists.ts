import * as z from "zod";
import type { GearSlotId } from "./guide";

// Listes BiS et pré-BiS de wowtbc.gg pour WoW Forever. Chaque page de spécialisation charge un fichier
// JSON (page-data.json) : les listes (« pre-raid », « pre-raid-realistic », « t1 »), et le détail de
// tous les objets et enchantements du jeu. Seuls ceux que les listes citent sont gardés, et le niveau
// d'objet de tous : la table du jeu ne publie pas celui de beaucoup de butins de raid. Le premier
// objet d'un emplacement est le BiS, les suivants sont les autres choix avec l'écart de valeur que le
// site estime. Fonctions pures : la lecture réseau est dans store.ts.

/** Un choix : l'objet, et son écart de valeur avec le BiS, en % ; null pour le BiS ou sans estimation. */
export type ListOption = { itemId: number; delta: number | null };

export type ListSlot = {
  /** Emplacement chez wowtbc.gg (« head », « finger 2 »). */
  id: string;
  slot: GearSlotId;
  options: ListOption[];
  /** Identifiant (sort) de l'enchantement conseillé. */
  enchant: number | null;
  /** Main gauche conseillée seulement avec une arme à une main : le BiS de la liste est une arme à deux mains. */
  optional: boolean;
};

export type BisList = { id: string; slots: ListSlot[] };

/** Objet cité par une liste ; name est le nom anglais, source et place viennent du site (« Kathris the Haunted », « Hyjal Summit »). */
export type ListItem = { name: string; quality: number | null; icon: string | null; twoHand: boolean; source: string | null; place: string | null };
/** Enchantement cité ; name est le nom anglais, qui sert quand enchants-data.ts ne le connaît pas encore. */
export type ListEnchant = { name: string };

/** levels : niveau d'objet, sous l'identifiant ; absent des listes lues avant la version 0.57.0 du site. */
export type BisLists = { lists: BisList[]; items: Record<string, ListItem>; enchants: Record<string, ListEnchant>; levels?: Record<string, number> };

const MAX_LISTS = 8;
const MAX_OPTIONS = 12;

const SLOTS: Readonly<Record<string, GearSlotId>> = {
  head: "tete",
  neck: "cou",
  shoulder: "epaules",
  back: "dos",
  chest: "torse",
  wrist: "poignets",
  hands: "mains",
  waist: "taille",
  legs: "jambes",
  feet: "pieds",
  "finger 1": "doigts",
  "finger 2": "doigts",
  "trinket 1": "bijoux",
  "trinket 2": "bijoux",
  weapon: "arme",
  "off hand": "main-gauche",
  ranged: "distance",
};
const SLOT_IDS = Object.keys(SLOTS);

const QUALITIES: Readonly<Record<string, number>> = { poor: 0, common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5 };

/** Listes reconnues : les deux pré-BiS, puis un BiS par palier de raid (« t1 », « t2 », « t2.5 »…). */
const LIST_ID = /^(?:pre-raid|pre-raid-realistic|t\d(?:\.5)?)$/;
export const isListId = (id: string) => LIST_ID.test(id);
/** Emplacement du personnage sous celui de la liste (« finger 2 » : doigts), ou undefined. */
export const listSlot = (slotId: string): GearSlotId | undefined => (Object.hasOwn(SLOTS, slotId) ? SLOTS[slotId] : undefined);

const itemId = z.number().int().positive().max(2_147_483_647);
const text = z.string().trim().max(200);
const page = z.object({ result: z.object({ pageContext: z.object({ bisList: z.record(z.string(), z.unknown()), gearData: z.array(z.unknown()), enchantsData: z.array(z.unknown()) }) }) });
const option = z.object({ id: itemId, delta: z.number().min(-100).max(1_000).optional() });
const list = z.object({
  gear: z.record(z.string(), z.array(option)),
  enchants: z.record(z.string(), z.object({ id: itemId })).optional(),
  offHandOptions: z.array(option).optional(),
});
const gear = z.object({
  id: itemId,
  name: text.min(1),
  rarity: z.string().optional(),
  icon: z.string().optional(),
  slot: z.string().optional(),
  source: text.optional(),
  source_type: text.optional(),
});
const level = z.object({ id: itemId, ilvl: z.number().int().positive().max(1_000) });
const enchant = z.object({ id: itemId, name: text.min(1) });

const readOptions = (options: z.infer<typeof option>[]): ListOption[] => options.slice(0, MAX_OPTIONS).map((entry) => ({ itemId: entry.id, delta: entry.delta ?? null }));
const orNull = (value: string | undefined) => (value === undefined || value === "" ? null : value);

/** Ordre d'affichage : les pré-BiS, du plus accessible au plus exigeant, puis les paliers de raid. */
const listRank = (id: string) => (id === "pre-raid-realistic" ? -2 : id === "pre-raid" ? -1 : Number(id.slice(1)));

/** Listes d'une page de wowtbc.gg ; null quand aucune n'y est reconnue. */
export function parseBisLists(body: string): BisLists | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const parsed = page.safeParse(json);
  if (!parsed.success) return null;
  const { bisList, gearData, enchantsData } = parsed.data.result.pageContext;

  const lists: BisList[] = [];
  for (const [id, value] of Object.entries(bisList)) {
    if (!LIST_ID.test(id) || lists.length >= MAX_LISTS) continue;
    const read = list.safeParse(value);
    if (!read.success) continue;
    const { gear: slots, enchants = {}, offHandOptions = [] } = read.data;
    const entries = SLOT_IDS.flatMap((slotId): ListSlot[] => {
      const optional = slotId === "off hand" && (slots[slotId] ?? []).length === 0;
      const options = readOptions(optional ? offHandOptions : (slots[slotId] ?? []));
      return options.length === 0 ? [] : [{ id: slotId, slot: SLOTS[slotId], options, enchant: optional ? null : (enchants[slotId]?.id ?? null), optional }];
    });
    if (entries.length > 0) lists.push({ id, slots: entries });
  }
  if (lists.length === 0) return null;
  lists.sort((a, b) => listRank(a.id) - listRank(b.id));

  const citedItems = new Set(lists.flatMap((entry) => entry.slots.flatMap((slot) => slot.options.map((choice) => choice.itemId))));
  const citedEnchants = new Set(lists.flatMap((entry) => entry.slots.map((slot) => slot.enchant)));
  const items: BisLists["items"] = {};
  const levels: Record<string, number> = {};
  for (const value of gearData) {
    const leveled = level.safeParse(value);
    if (leveled.success) levels[String(leveled.data.id)] = leveled.data.ilvl;
    const read = gear.safeParse(value);
    if (!read.success || !citedItems.has(read.data.id)) continue;
    const { data } = read;
    items[String(data.id)] = {
      name: data.name,
      quality: QUALITIES[data.rarity ?? ""] ?? null,
      icon: data.icon !== undefined && /^[a-z0-9_-]{1,100}$/i.test(data.icon) ? data.icon.toLowerCase() : null,
      twoHand: data.slot === "two-hand",
      source: orNull(data.source),
      place: orNull(data.source_type),
    };
  }
  const enchants: BisLists["enchants"] = {};
  for (const value of enchantsData) {
    const read = enchant.safeParse(value);
    if (read.success && citedEnchants.has(read.data.id)) enchants[String(read.data.id)] = { name: read.data.name };
  }
  return { lists, items, enchants, levels };
}

/** Nom et explication d'une liste, pour le sélecteur. */
export function listLabel(id: string): { label: string; hint: string } {
  if (id === "pre-raid") return { label: "Pré-BiS", hint: "Le meilleur équipement avant les raids, sans JcJ classé ni épique du monde lié quand équipé" };
  if (id === "pre-raid-realistic") return { label: "Pré-BiS accessible", hint: "Le pré-BiS sans aucun objet épique ni butin du monde lié quand équipé : ce qui s'obtient sans fortune ni chance" };
  const tier = id.slice(1).replace(".", ",");
  return { label: `BiS T${tier}`, hint: `Le meilleur équipement du palier ${tier}, raids compris, sans JcJ classé ni épique du monde lié quand équipé` };
}
