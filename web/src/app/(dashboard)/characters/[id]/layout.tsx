import { notFound } from "next/navigation";
import { CharacterTabs } from "@/components/character-tabs";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { getCharacterNeighbors } from "@/lib/dashboard/queries";
import { classKey } from "@/lib/wow/format";
import { CharacterHero } from "./hero";
import { loadCharacterPage } from "./load";

/** En-tête et onglets d'un personnage, communs à sa fiche et à son BiS : ils restent en place de l'un à l'autre. */
export default async function CharacterLayout({ children, params }: LayoutProps<"/characters/[id]">) {
  await requireSession();
  const character = await loadCharacterPage(params);
  if (!character) notFound();
  const neighbors = await getCharacterNeighbors(getDatabase(), character.id);
  return (
    <div data-class={classKey(character.class)}>
      <CharacterHero character={character} neighbors={neighbors} now={new Date()} />
      <CharacterTabs characterId={character.id} />
      {children}
    </div>
  );
}
