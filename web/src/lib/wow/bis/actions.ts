"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import * as z from "zod";
import { getDatabase } from "@/db/client";
import * as t from "@/db/schema";
import { requireSession } from "@/lib/auth/session";
import { describeError } from "@/lib/errors";
import { RateLimiter } from "@/lib/rate-limit";
import { findSpec } from "./specs";
import { ensureGuides, saveCharacterSpec } from "./store";

// Chaque action vérifie la session elle-même : une Server Action est un point d'entrée HTTP à part
// entière, joignable sans passer par la page qui l'affiche.

export type BisFormState = { error?: string; saved?: string };

const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
// Chaque demande lit au plus deux pages chez Wowhead ; une page gardée n'est pas relue avant sa pause.
const BIS_LIMIT = { max: 20, windowMs: 10 * 60_000 };
const bisLimiter = new RateLimiter();

/**
 * Bouton « Voir le BiS » ou « Actualiser » de la fiche : retient la spécialisation, puis lit chez
 * Wowhead le guide et le butin d'Onyxia s'ils manquent ou datent (« Actualiser » : tout de suite).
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
    await saveCharacterSpec(db, characterId.data, spec.key, now);
    const result = await ensureGuides(db, spec.key, { now, force: formData.get("intent") === "refresh" });
    revalidatePath(`/characters/${characterId.data}`);
    return result.ok ? { saved: "BiS à jour." } : { error: result.error };
  } catch (error) {
    console.error(JSON.stringify({ event: "bis.request.failed", characterId: characterId.data, spec: spec.key, error: describeError(error) }));
    return { error: "Le BiS n'a pas pu être lu : réessayez dans un instant." };
  }
}
