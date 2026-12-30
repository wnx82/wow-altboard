import { Suspense } from "react";
import { CharacterBis } from "@/components/character-bis";
import { SectionTitle } from "@/components/ui";
import { getDatabase } from "@/db/client";
import { describeError } from "@/lib/errors";
import { readOwnedStatsAction, requestBisAction } from "@/lib/wow/bis/actions";
import { loadCharacterBis } from "@/lib/wow/bis/load";

type BisCharacter = { id: number; name: string; class: string | null; faction: string | null };

/**
 * Section BiS niveau 60 de la fiche : les listes BiS et pré-BiS de wowtbc.gg et le guide Wowhead de la
 * spécialisation choisie (ou supposée), comparés à l'équipement porté et gardé. Elle lit l'inventaire de tous les
 * personnages : elle arrive après le reste de la page.
 */
export function BisSection({ character, now }: { character: BisCharacter; now: Date }) {
  return (
    <section aria-labelledby="bis" className="mt-8">
      <SectionTitle aside={<span className="text-xs text-faint">wowtbc.gg et Wowhead · WoW Forever</span>}>
        <span id="bis">BiS niveau 60</span>
      </SectionTitle>
      <Suspense fallback={<div className="panel p-5 text-sm text-muted">Lecture du BiS…</div>}>
        <BisContent character={character} now={now} />
      </Suspense>
    </section>
  );
}

async function BisContent({ character, now }: { character: BisCharacter; now: Date }) {
  let state: Awaited<ReturnType<typeof loadCharacterBis>>;
  try {
    state = await loadCharacterBis(getDatabase(), character, now);
  } catch (error) {
    // Base indisponible : le reste de la fiche reste lisible.
    console.error(JSON.stringify({ event: "character.bis.failed", characterId: character.id, error: describeError(error) }));
    return <p className="panel p-5 text-sm text-muted">Le BiS est momentanément indisponible : réessayez dans un instant.</p>;
  }
  if (state.state === "unsupported") {
    return <p className="panel p-5 text-sm text-muted">Aucune liste BiS n&apos;est publiée pour cette classe dans WoW Forever.</p>;
  }
  return <CharacterBis view={state.view} specs={state.specs} action={requestBisAction} statsAction={readOwnedStatsAction} now={now.toISOString()} />;
}
