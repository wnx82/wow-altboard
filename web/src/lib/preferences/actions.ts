"use server";

import { revalidatePath } from "next/cache";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { readHomeLayout } from "@/lib/dashboard/home-layout";
import { writeHomeLayout, writePins } from "./store";

// La session est vérifiée ici même : une Server Action est un point d'entrée HTTP à part entière. Les
// valeurs reçues sont relues comme celles de la base : seuls les blocs et les pages connus restent.

/** Enregistre l'ordre et la visibilité des blocs de l'accueil ; null : disposition d'origine. */
export async function saveHomeLayoutAction(layout: unknown): Promise<void> {
  const session = await requireSession();
  await writeHomeLayout(getDatabase(), session.userId, layout === null ? null : readHomeLayout(layout));
  revalidatePath("/");
}

/** Enregistre les pages épinglées, dans l'ordre ; renvoie celles qui ont été gardées. */
export async function savePinsAction(pins: unknown): Promise<string[]> {
  const session = await requireSession();
  const kept = await writePins(getDatabase(), session.userId, Array.isArray(pins) ? pins.slice(0, 100) : []);
  // L'en-tête est rendu par le layout, partagé par toutes les pages.
  revalidatePath("/", "layout");
  return kept;
}
