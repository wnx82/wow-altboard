"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { getDatabase } from "@/db/client";
import * as t from "@/db/schema";
import { requireSession } from "@/lib/auth/session";
import { loadGearPlanner } from "@/lib/dashboard/gear-planner-data";
import { describeError } from "@/lib/errors";
import { RateLimiter } from "@/lib/rate-limit";
import { findEnchant } from "./enchants";
import { isListId, listSlot } from "./lists";
import { readOwnedTooltips } from "./owned-load";
import { findSpec, listKey } from "./specs";
import { clearBisChoices, ensureGuides, ensureLists, isBisLists, loadGuides, saveBisChoice, saveCharacterSpec } from "./store";

// Chaque action vérifie la session elle-même : une Server Action est un point d'entrée HTTP à part
// entière, joignable sans passer par la page qui l'affiche.

export type BisFormState = { error?: string; saved?: string };

const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
// Chaque demande lit au plus deux pages chez Wowhead et une chez wowtbc.gg ; une page gardée n'est pas relue avant sa pause.
const BIS_LIMIT = { max: 20, windowMs: 10 * 60_000 };
const bisLimiter = new RateLimiter();
// Lecture des caractéristiques : au plus trois bulles à la fois, pendant le temps donné.
const STATS_LIMIT = { max: 20, windowMs: 10 * 60_000 };
const statsLimiter = new RateLimiter();
/** Temps de lecture des caractéristiques après le guide, puis par clic sur « Lire les caractéristiques ». */
const FIRST_BUDGET_MS = 8_000;
const STATS_BUDGET_MS = 20_000;

/**
 * Lectures de l'onglet BiS, selon intent :
 * - « show » (choix de la spécialisation) et « refresh » (« Actualiser ») retiennent la spécialisation, puis
 *   lisent les listes BiS et pré-BiS chez wowtbc.gg, le guide (s'il existe) et le butin d'Onyxia chez
 *   Wowhead, s'ils manquent ou datent (« refresh » : tout de suite). Un site en échec n'empêche pas de
 *   montrer l'autre ;
 * - « read » lit la seule source que la vue affichée n'a pas encore (source : listes ou guide), sans rien
 *   retenir : la section l'envoie d'elle-même, parfois pour une spécialisation supposée.
 */
export async function requestBisAction(_previous: BisFormState, formData: FormData): Promise<BisFormState> {
  const session = await requireSession();
  if (!bisLimiter.consume(`bis:${session.userId}`, BIS_LIMIT)) return { error: "Trop de demandes. Réessayez dans quelques minutes." };
  const characterId = id.safeParse(formData.get("characterId"));
  const specKey = formData.get("spec");
  if (!characterId.success || typeof specKey !== "string") return { error: "Demande illisible." };
  const db = getDatabase();
  const [character] = await db.select({ class: t.characters.class }).from(t.characters).where(eq(t.characters.id, characterId.data));
  if (!character) return { error: "Personnage introuvable." };
  const spec = findSpec(specKey);
  if (!spec || spec.classToken !== character.class) return { error: "Spécialisation inconnue pour cette classe." };

  const now = new Date();
  try {
    const intent = formData.get("intent");
    const only = intent === "read" ? formData.get("source") : null;
    if (intent !== "read") await saveCharacterSpec(db, characterId.data, spec.key, now);
    const options = { now, force: intent === "refresh" };
    const results = await Promise.all([
      ...(only !== "guide" ? [ensureLists(db, spec, options)] : []),
      ...(only !== "listes" && spec.wowhead ? [ensureGuides(db, spec.key, options)] : []),
    ]);
    const errors = results.flatMap((result) => (result.ok ? [] : [result.error]));
    // Puis les caractéristiques des objets possédés, tant que le temps le permet ; un échec n'efface pas le guide lu.
    if (intent !== "read" && errors.length < results.length) {
      await readOwnedTooltips(db, await loadGearPlanner(db, now), { id: characterId.data, class: spec.classToken }, { now, budgetMs: FIRST_BUDGET_MS }).catch((error: unknown) => {
        console.error(JSON.stringify({ event: "bis.stats.failed", characterId: characterId.data, error: describeError(error) }));
      });
    }
    revalidatePath(`/characters/${characterId.data}/bis`);
    return errors.length === 0 ? { saved: "BiS à jour." } : { error: errors.join(" ") };
  } catch (error) {
    console.error(JSON.stringify({ event: "bis.request.failed", characterId: characterId.data, spec: spec.key, error: describeError(error) }));
    return { error: "Le BiS n'a pas pu être lu : réessayez dans un instant." };
  }
}

/**
 * Bouton « Lire les caractéristiques » : lit chez Wowhead les bulles des objets possédés qui
 * manquent, les plus hauts niveaux d'objet d'abord, pendant au plus STATS_BUDGET_MS.
 */
export async function readOwnedStatsAction(_previous: BisFormState, formData: FormData): Promise<BisFormState> {
  const session = await requireSession();
  if (!statsLimiter.consume(`bis-stats:${session.userId}`, STATS_LIMIT)) return { error: "Trop de demandes. Réessayez dans quelques minutes." };
  const characterId = id.safeParse(formData.get("characterId"));
  if (!characterId.success) return { error: "Demande illisible." };
  const db = getDatabase();
  const [character] = await db.select({ class: t.characters.class }).from(t.characters).where(eq(t.characters.id, characterId.data));
  if (!character?.class) return { error: "Personnage introuvable." };

  const now = new Date();
  try {
    const result = await readOwnedTooltips(db, await loadGearPlanner(db, now), { id: characterId.data, class: character.class }, { now, budgetMs: STATS_BUDGET_MS });
    revalidatePath(`/characters/${characterId.data}/bis`);
    if (result.read === 0 && result.left > 0) return { error: "Wowhead ne répond pas : réessayez dans quelques minutes." };
    return { saved: result.left > 0 ? `${result.read} objets lus, ${result.left} restent : cliquez encore.` : "Caractéristiques à jour." };
  } catch (error) {
    console.error(JSON.stringify({ event: "bis.stats.failed", characterId: characterId.data, error: describeError(error) }));
    return { error: "Les caractéristiques n'ont pas pu être lues : réessayez dans un instant." };
  }
}

const choice = z.object({
  characterId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  spec: z.string().max(60),
  list: z.string().max(20).refine(isListId),
  slot: z.string().max(20).refine((slot) => listSlot(slot) !== undefined),
  change: z.union([z.strictObject({ itemId: z.number().int().positive().nullable() }), z.strictObject({ enchantId: z.number().int().positive().nullable() })]),
});
export type BisChoiceRequest = z.input<typeof choice>;

/** Le personnage existe, et la spécialisation est de sa classe. */
async function characterSpec(characterId: number, specKey: string) {
  const [character] = await getDatabase().select({ class: t.characters.class }).from(t.characters).where(eq(t.characters.id, characterId));
  const spec = findSpec(specKey);
  return character && spec?.classToken === character.class ? spec : null;
}

/**
 * Retient l'objet ou l'enchantement choisi à un emplacement d'une liste BiS ; null revient au conseil de la
 * liste. Un objet que la liste gardée ne propose pas à cet emplacement est refusé, comme un enchantement inconnu.
 */
export async function chooseBisAction(request: BisChoiceRequest): Promise<BisFormState> {
  await requireSession();
  const read = choice.safeParse(request);
  if (!read.success) return { error: "Choix illisible." };
  const { characterId, list, slot, change } = read.data;
  const spec = await characterSpec(characterId, read.data.spec);
  if (!spec) return { error: "Spécialisation inconnue pour ce personnage." };
  const db = getDatabase();
  if ("enchantId" in change) {
    if (change.enchantId !== null && !findEnchant(change.enchantId)) return { error: "Enchantement inconnu." };
  } else if (change.itemId !== null) {
    const stored = (await loadGuides(db, [listKey(spec)])).get(listKey(spec))?.data;
    const options = isBisLists(stored) ? stored.lists.find((entry) => entry.id === list)?.slots.find((entry) => entry.id === slot)?.options : undefined;
    if (!options?.some((option) => option.itemId === change.itemId)) return { error: "La liste ne propose pas cet objet ici." };
  }
  await saveBisChoice(db, { characterId, spec: spec.key, list, slot }, change, new Date());
  revalidatePath(`/characters/${characterId}/bis`);
  return {};
}

/** Oublie tous les choix d'une liste. */
export async function resetBisAction(request: Pick<BisChoiceRequest, "characterId" | "spec" | "list">): Promise<BisFormState> {
  await requireSession();
  const read = choice.pick({ characterId: true, spec: true, list: true }).safeParse(request);
  if (!read.success) return { error: "Demande illisible." };
  const spec = await characterSpec(read.data.characterId, read.data.spec);
  if (!spec) return { error: "Spécialisation inconnue pour ce personnage." };
  await clearBisChoices(getDatabase(), { ...read.data, spec: spec.key });
  revalidatePath(`/characters/${read.data.characterId}/bis`);
  return {};
}
