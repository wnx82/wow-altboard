import { cache } from "react";
import { getDatabase } from "@/db/client";
import { getCharacterDetail, type CharacterDetail } from "@/lib/dashboard/queries";

// L'identifiant vient de l'URL : seul un entier positif est accepté. Mis en cache le temps de la
// requête : l'en-tête, les métadonnées et l'onglet affiché partagent une seule lecture.
const loadCharacter = cache(
  async (id: string): Promise<CharacterDetail | null> => (/^[1-9]\d{0,14}$/.test(id) ? getCharacterDetail(getDatabase(), Number(id)) : null),
);

export async function loadCharacterPage(params: Promise<{ id: string }>): Promise<CharacterDetail | null> {
  return loadCharacter((await params).id);
}
