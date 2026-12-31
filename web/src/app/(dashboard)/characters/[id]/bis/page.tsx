import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CharacterBis } from "@/components/character-bis";
import { getDatabase } from "@/db/client";
import { requireSession } from "@/lib/auth/session";
import { describeError } from "@/lib/errors";
import { readOwnedStatsAction, requestBisAction } from "@/lib/wow/bis/actions";
import { loadCharacterBis } from "@/lib/wow/bis/load";
import { loadCharacterPage } from "../load";

type BisCharacter = { id: number; name: string; class: string | null; faction: string | null };

export async function generateMetadata({ params }: PageProps<"/characters/[id]/bis">): Promise<Metadata> {
  // Le titre porte le nom du personnage : même contrôle que la page.
  await requireSession();
  const character = await loadCharacterPage(params);
  return { title: character ? `BiS de ${character.name}` : "Personnage introuvable" };
}

/**
 * Onglet BiS niveau 60 d'un personnage : les listes BiS et pré-BiS de wowtbc.gg et le guide Wowhead de la
 * spécialisation choisie (ou supposée), comparés à l'équipement porté et gardé. Le contenu lit
 * l'inventaire de tous les personnages : il arrive après l'en-tête.
 */
export default async function CharacterBisPage({ params }: PageProps<"/characters/[id]/bis">) {
  await requireSession();
  const character = await loadCharacterPage(params);
  if (!character) notFound();
  return (
    <section aria-label="BiS niveau 60" className="mt-5">
      <Suspense fallback={<div className="panel p-5 text-sm text-muted">Lecture du BiS…</div>}>
        <BisContent character={character} now={new Date()} />
      </Suspense>
    </section>
  );
}

async function BisContent({ character, now }: { character: BisCharacter; now: Date }) {
  let state: Awaited<ReturnType<typeof loadCharacterBis>>;
  try {
    state = await loadCharacterBis(getDatabase(), character, now);
  } catch (error) {
    // Base indisponible : l'en-tête et les onglets restent utilisables.
    console.error(JSON.stringify({ event: "character.bis.failed", characterId: character.id, error: describeError(error) }));
    return <p className="panel p-5 text-sm text-muted">Le BiS est momentanément indisponible : réessayez dans un instant.</p>;
  }
  if (state.state === "unsupported") {
    return <p className="panel p-5 text-sm text-muted">Aucune liste BiS n&apos;est publiée pour cette classe dans WoW Forever.</p>;
  }
  return <CharacterBis view={state.view} specs={state.specs} action={requestBisAction} statsAction={readOwnedStatsAction} now={now.toISOString()} />;
}
