"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import type { CharacterLink } from "@/lib/dashboard/queries";
import { classKey } from "@/lib/wow/format";

// Onglets d'un personnage. Chacun a son adresse : il s'ouvre dans un nouvel onglet du navigateur et se
// garde en favori. Passer au personnage voisin garde l'onglet en cours.

const TABS = [
  { segment: null, path: "", label: "Fiche" },
  { segment: "bis", path: "/bis", label: "BiS niveau 60" },
] as const;

export function CharacterTabs({ characterId }: { characterId: number }) {
  const segment = useSelectedLayoutSegment();
  return (
    <nav aria-label="Onglets du personnage" className="character-tabs">
      {TABS.map((tab) => (
        <Link key={tab.label} href={`/characters/${characterId}${tab.path}`} scroll={false} className="character-tab" aria-current={segment === tab.segment ? "page" : undefined}>
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** Personnage voisin dans l'ordre de l'accueil (niveau décroissant, puis nom). */
export function NeighborLink({ character, direction }: { character: CharacterLink | null; direction: "previous" | "next" }) {
  const segment = useSelectedLayoutSegment();
  if (!character) return null;
  const previous = direction === "previous";
  const path = TABS.find((tab) => tab.segment === segment)?.path ?? "";
  return (
    <Link href={`/characters/${character.id}${path}`} prefetch={false} rel={previous ? "prev" : "next"} className="hover:underline" data-class={classKey(character.class)}>
      <span className="text-muted">{previous ? "← Précédent : " : "Suivant : "}</span>
      <span className="class-text font-semibold">{character.name}</span>
      {!previous && <span className="text-muted"> →</span>}
    </Link>
  );
}
