import { and, eq, inArray, like, ne, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import * as t from "@/db/schema";
import { type Fetch, readLimited } from "@/lib/economy/item-names";
import { type BisGuide, parseBisGuide, parseRaidLoot, type RaidLoot } from "./guide";
import { type BisLists, listSlot, parseBisLists } from "./lists";
import { type BisSpec, findSpec, guideUrl, isGuideKey, listDataUrl, listKey, listPageUrl, ONYXIA_LOOT_KEY } from "./specs";

// Guides de Wowhead gardés en base. Un guide est lu chez Wowhead la première fois que sa vue s'ouvre sur
// la fiche d'un personnage ; ensuite seulement quand une spécialisation est choisie, au plus une fois par
// FRESH_MS, sauf actualisation demandée ; une page de guide fait 100 à 300 Kio. Wowhead injoignable : le guide gardé reste affiché. Les listes BiS et pré-BiS de
// wowtbc.gg suivent les mêmes règles et vont dans la même table (clé « wowtbc/<spé> ») ; leur fichier
// fait environ 650 Kio.

/** Un guide gardé est relu au-delà de ce délai, quand le BiS est demandé. */
export const FRESH_MS = 24 * 60 * 60 * 1000;
/** « Actualiser » ne relit pas un guide lu il y a moins longtemps. */
export const REFRESH_PAUSE_MS = 2 * 60 * 1000;
const TIMEOUT_MS = 15_000;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_CONCURRENT = 2;

export type StoredGuide<T> = { key: string; url: string; title: string | null; modifiedAt: Date | null; fetchedAt: Date; data: T };
export type GuideResult = { ok: true } | { ok: false; error: string };

type Site = { name: string; accept: string; missing: string };
const WOWHEAD: Site = { name: "Wowhead", accept: "text/html", missing: "Wowhead n'a pas ce guide pour WoW Forever." };
const WOWTBC: Site = { name: "wowtbc.gg", accept: "application/json", missing: "wowtbc.gg n'a pas de liste pour cette spécialisation." };

/** Page d'un guide ou fichier d'une liste ; une redirection veut dire que le site ne l'a pas pour WoW Forever. */
async function fetchPage(fetchImpl: Fetch, url: string, site: Site): Promise<{ ok: true; body: string } | { ok: false; error: string }> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { accept: site.accept, "user-agent": "wow-altboard" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Un guide absent renvoie vers celui d'une autre version du jeu : il ne faut pas le suivre.
      redirect: "manual",
    });
  } catch (error) {
    const name = (error as { name?: string })?.name;
    return { ok: false, error: name === "TimeoutError" || name === "AbortError" ? `${site.name} ne répond pas (délai dépassé).` : `${site.name} injoignable.` };
  }
  if (response.status === 404 || (response.status >= 300 && response.status < 400)) return { ok: false, error: site.missing };
  if (!response.ok) return { ok: false, error: `${site.name} a répondu ${response.status}.` };
  const body = await readLimited(response, MAX_BYTES).catch(() => null);
  if (body === null) return { ok: false, error: `Page de ${site.name} trop volumineuse ou interrompue.` };
  return { ok: true, body };
}

/** Guide lu dans la page : BiS d'une spécialisation, ou butin d'Onyxia ; null quand rien n'y est reconnu. */
function parseGuide(key: string, html: string): BisGuide | RaidLoot | null {
  if (key === ONYXIA_LOOT_KEY) return parseRaidLoot(html);
  const spec = findSpec(key);
  if (!spec) return null;
  const guide = parseBisGuide(html, spec.classToken);
  return guide && guide.sections.length > 0 ? guide : null;
}

// Une même page demandée deux fois pendant sa lecture n'est lue qu'une fois ; deux lectures au plus à la fois.
const inflight = new Map<string, Promise<GuideResult>>();
let running = 0;
const waiting: (() => void)[] = [];

async function limited<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  running += 1;
  try {
    return await task();
  } finally {
    running -= 1;
    waiting.shift()?.();
  }
}

type GuideRow = Omit<typeof t.wowheadGuides.$inferInsert, "key" | "fetchedAt">;

/** Lit une page et la garde sous sa clé ; en cas d'échec, l'ancienne reste. */
async function refresh(db: Database, key: string, options: { now: Date; fetch?: Fetch }, read: (fetchImpl: Fetch) => Promise<{ ok: true; row: GuideRow } | { ok: false; error: string }>): Promise<GuideResult> {
  const pending = inflight.get(key);
  if (pending) return pending;
  const work = limited(async (): Promise<GuideResult> => {
    const result = await read(options.fetch ?? fetch);
    if (!result.ok) return result;
    const row = { ...result.row, fetchedAt: options.now };
    await db.insert(t.wowheadGuides).values({ key, ...row }).onConflictDoUpdate({ target: t.wowheadGuides.key, set: row });
    return { ok: true };
  }).finally(() => inflight.delete(key));
  inflight.set(key, work);
  return work;
}

/** Relit un guide chez Wowhead et le garde ; en cas d'échec, l'ancien reste. */
export async function refreshGuide(db: Database, key: string, options: { now: Date; fetch?: Fetch }): Promise<GuideResult> {
  if (!isGuideKey(key)) return { ok: false, error: "Guide inconnu." };
  return refresh(db, key, options, async (fetchImpl) => {
    const url = guideUrl(key);
    const fetched = await fetchPage(fetchImpl, url, WOWHEAD);
    if (!fetched.ok) return fetched;
    const data = parseGuide(key, fetched.body);
    if (data === null) return { ok: false, error: "Guide de Wowhead illisible : aucune table d'objets reconnue." };
    return { ok: true, row: { url, title: data.title, modifiedAt: data.modifiedAt === null ? null : new Date(data.modifiedAt), data } };
  });
}

/** Relit les listes BiS et pré-BiS d'une spécialisation chez wowtbc.gg et les garde ; en cas d'échec, les anciennes restent. */
export async function refreshLists(db: Database, spec: BisSpec, options: { now: Date; fetch?: Fetch }): Promise<GuideResult> {
  return refresh(db, listKey(spec), options, async (fetchImpl) => {
    const fetched = await fetchPage(fetchImpl, listDataUrl(spec), WOWTBC);
    if (!fetched.ok) return fetched;
    const data = parseBisLists(fetched.body);
    if (data === null) return { ok: false, error: "Page de wowtbc.gg illisible : aucune liste reconnue." };
    return { ok: true, row: { url: listPageUrl(spec), title: null, modifiedAt: null, data } };
  });
}

/** Guides gardés, sous leur clé. */
export async function loadGuides(db: Database, keys: readonly string[]): Promise<Map<string, StoredGuide<BisGuide | RaidLoot | BisLists>>> {
  if (keys.length === 0) return new Map();
  const rows = await db.select().from(t.wowheadGuides).where(inArray(t.wowheadGuides.key, [...new Set(keys)]));
  return new Map(rows.map((row) => [row.key, row]));
}

/** Un guide de BiS gardé est-il lisible ? Protège la page d'une ligne écrite par une version plus ancienne. */
export const isBisGuide = (data: unknown): data is BisGuide => typeof data === "object" && data !== null && Array.isArray((data as BisGuide).sections);
export const isRaidLoot = (data: unknown): data is RaidLoot => typeof data === "object" && data !== null && Array.isArray((data as RaidLoot).itemIds);
export const isBisLists = (data: unknown): data is BisLists =>
  typeof data === "object" && data !== null && Array.isArray((data as BisLists).lists) && (data as BisLists).lists.length > 0 && typeof (data as BisLists).items === "object";

/** Une page gardée est-elle à relire ? Au-delà de FRESH_MS, ou de REFRESH_PAUSE_MS avec force. */
function isStale(row: { fetchedAt: Date } | undefined, options: { now: Date; force?: boolean }): boolean {
  if (!row) return true;
  return options.now.getTime() - row.fetchedAt.getTime() >= (options.force ? REFRESH_PAUSE_MS : FRESH_MS);
}

/** Listes de wowtbc.gg d'une spécialisation, relues si elles manquent ou datent, comme les guides, ou si elles datent d'avant les niveaux d'objet. */
export async function ensureLists(db: Database, spec: BisSpec, options: { now: Date; fetch?: Fetch; force?: boolean }): Promise<GuideResult> {
  const key = listKey(spec);
  const stored = (await loadGuides(db, [key])).get(key);
  if (!isStale(stored, options) && isBisLists(stored?.data) && stored.data.levels) return { ok: true };
  const result = await refreshLists(db, spec, options);
  if (result.ok) return result;
  console.error(JSON.stringify({ event: "bis.guide.failed", key, error: result.error }));
  return stored ? { ok: false, error: `${result.error} Les listes lues précédemment restent affichées.` } : result;
}

/**
 * Guide d'une spécialisation et butin d'Onyxia, relus s'ils manquent ou s'ils ont plus de FRESH_MS ;
 * avec force, relus aussi s'ils ont plus de REFRESH_PAUSE_MS. Renvoie l'erreur du guide de la
 * spécialisation ; celle du butin d'Onyxia, accessoire, est seulement journalisée.
 */
export async function ensureGuides(db: Database, specKey: string, options: { now: Date; fetch?: Fetch; force?: boolean }): Promise<GuideResult> {
  const keys = [specKey, ONYXIA_LOOT_KEY];
  const stored = await loadGuides(db, keys);
  const [spec, loot] = await Promise.all(keys.map((key) => (isStale(stored.get(key), options) ? refreshGuide(db, key, options) : Promise.resolve<GuideResult>({ ok: true }))));
  if (!loot.ok) console.error(JSON.stringify({ event: "bis.guide.failed", key: ONYXIA_LOOT_KEY, error: loot.error }));
  if (!spec.ok) {
    console.error(JSON.stringify({ event: "bis.guide.failed", key: specKey, error: spec.error }));
    // Le guide gardé reste utilisable : l'échec est dit, la page garde l'ancien.
    return stored.has(specKey) ? { ok: false, error: `${spec.error} Le guide lu précédemment reste affiché.` } : spec;
  }
  return { ok: true };
}

/** Spécialisation retenue pour le BiS d'un personnage, ou null. */
export async function loadCharacterSpec(db: Database, characterId: number): Promise<string | null> {
  const [row] = await db.select({ spec: t.characterBisSpecs.spec }).from(t.characterBisSpecs).where(eq(t.characterBisSpecs.characterId, characterId));
  return row?.spec ?? null;
}

export async function saveCharacterSpec(db: Database, characterId: number, spec: string, now: Date): Promise<void> {
  await db
    .insert(t.characterBisSpecs)
    .values({ characterId, spec, updatedAt: now })
    .onConflictDoUpdate({ target: t.characterBisSpecs.characterId, set: { spec, updatedAt: now } });
}

/** Choix d'un emplacement ; null : celui de la liste. */
export type BisChoice = { itemId: number | null; enchantId: number | null };
/** Choix d'une spécialisation : par liste (« t1 »), puis par emplacement (« finger 2 »). */
export type BisChoices = Record<string, Record<string, BisChoice>>;

const choiceKey = (spec: string, list: string) => `${spec}:${list}`;

/** Choix d'un personnage pour une spécialisation, toutes listes confondues. */
export async function loadBisChoices(db: Database, characterId: number, spec: string): Promise<BisChoices> {
  const prefix = choiceKey(spec, "");
  const { list, slot, itemId, enchantId } = t.characterBisChoices;
  const rows = await db
    .select({ list, slot, itemId, enchantId })
    .from(t.characterBisChoices)
    .where(and(eq(t.characterBisChoices.characterId, characterId), like(list, `${prefix}%`)));
  const choices: BisChoices = {};
  for (const row of rows) (choices[row.list.slice(prefix.length)] ??= {})[row.slot] = { itemId: row.itemId, enchantId: row.enchantId };
  return choices;
}

/**
 * Retient l'objet ou l'enchantement d'un emplacement ; null rend la main à la liste. Un anneau ou un bijou
 * choisi à une place quitte l'autre : il ne se porte qu'une fois.
 */
export async function saveBisChoice(
  db: Database,
  target: { characterId: number; spec: string; list: string; slot: string },
  change: { itemId: number | null } | { enchantId: number | null },
  now: Date,
): Promise<void> {
  const table = t.characterBisChoices;
  const key = { characterId: target.characterId, list: choiceKey(target.spec, target.list), slot: target.slot };
  const ofList = and(eq(table.characterId, key.characterId), eq(table.list, key.list));
  const [column, value] = "itemId" in change ? (["itemId", change.itemId] as const) : (["enchantId", change.enchantId] as const);
  const other = column === "itemId" ? table.enchantId : table.itemId;
  await db.transaction(async (tx) => {
    if (value === null) {
      // Ligne sans autre choix : elle part, la base refuse une ligne vide.
      await tx.delete(table).where(and(ofList, eq(table.slot, key.slot), sql`${other} is null`));
      await tx.update(table).set({ [column]: null, updatedAt: now }).where(and(ofList, eq(table.slot, key.slot)));
      return;
    }
    const twins = column === "itemId" && /[12]$/.test(key.slot) ? [1, 2].map((place) => key.slot.replace(/[12]$/, String(place))).filter((slot) => listSlot(slot) !== undefined) : [];
    if (twins.length > 0) {
      const twin = and(ofList, inArray(table.slot, twins), ne(table.slot, key.slot), eq(table.itemId, value));
      await tx.delete(table).where(and(twin, sql`${table.enchantId} is null`));
      await tx.update(table).set({ itemId: null, updatedAt: now }).where(twin);
    }
    await tx
      .insert(table)
      .values({ ...key, [column]: value, updatedAt: now })
      .onConflictDoUpdate({ target: [table.characterId, table.list, table.slot], set: { [column]: value, updatedAt: now } });
  });
}

/** Oublie tous les choix d'une liste : elle redevient celle de wowtbc.gg. */
export async function clearBisChoices(db: Database, target: { characterId: number; spec: string; list: string }): Promise<void> {
  await db.delete(t.characterBisChoices).where(and(eq(t.characterBisChoices.characterId, target.characterId), eq(t.characterBisChoices.list, choiceKey(target.spec, target.list))));
}
