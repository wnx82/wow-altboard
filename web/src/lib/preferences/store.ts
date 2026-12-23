import { eq } from "drizzle-orm";
import { cache } from "react";
import { getDatabase, type DatabaseOrTransaction } from "@/db/client";
import { adminUsers } from "@/db/schema";
import { type HomeLayout, isDefaultLayout, readHomeLayout } from "@/lib/dashboard/home-layout";
import { readPins } from "@/lib/navigation";

// Préférences d'un compte du site, gardées en base : les mêmes sur le PC et sur le téléphone. (La vue
// cartes ou tableau et les comptes repliés restent propres à chaque navigateur, voir view-prefs.ts.)

export type Preferences = { home: HomeLayout; pins: string[] };

export async function readPreferences(db: DatabaseOrTransaction, userId: number): Promise<Preferences> {
  const [row] = await db.select({ home: adminUsers.homeLayout, pins: adminUsers.pinnedPages }).from(adminUsers).where(eq(adminUsers.id, userId));
  return { home: readHomeLayout(row?.home), pins: readPins(row?.pins) };
}

/** Une seule lecture par rendu : l'en-tête et l'accueil en ont besoin tous les deux. */
export const loadPreferences = cache((userId: number) => readPreferences(getDatabase(), userId));

/** Null, ou la disposition d'origine : rien n'est gardé, et une future mise à jour s'applique telle quelle. */
export async function writeHomeLayout(db: DatabaseOrTransaction, userId: number, layout: HomeLayout | null): Promise<void> {
  await db
    .update(adminUsers)
    .set({ homeLayout: layout === null || isDefaultLayout(layout) ? null : layout })
    .where(eq(adminUsers.id, userId));
}

export async function writePins(db: DatabaseOrTransaction, userId: number, pins: readonly string[]): Promise<string[]> {
  const kept = readPins(pins);
  await db
    .update(adminUsers)
    .set({ pinnedPages: kept.length === 0 ? null : kept })
    .where(eq(adminUsers.id, userId));
  return kept;
}
