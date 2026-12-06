"use client";

import Link from "next/link";
import { useActionState } from "react";
import { addShoppingAction, type ShoppingFormState } from "@/lib/shopping/actions";
import { classKey } from "@/lib/wow/format";
import { trackWritsAction, type WritFormState } from "@/lib/writs/actions";

// Formulaires de la page Commissions qui écrivent : liste d'achats et suivi du jour. Les lignes et les
// commissions viennent de la page ; l'action les relit et les valide.

function Status({ state, link }: { state: ShoppingFormState | WritFormState; link?: { href: string; label: string } }) {
  if (!state.error && !state.saved) return null;
  return (
    <span className="text-xs" role="status">
      {state.error ? (
        <span className="text-danger">{state.error}</span>
      ) : (
        <span className="text-ok">
          {state.saved}
          {link && (
            <>
              {" "}
              <Link href={link.href} prefetch={false} className="text-gold hover:underline">
                {link.label}
              </Link>
            </>
          )}
        </span>
      )}
    </span>
  );
}

/** Ajoute des objets à la liste d'achats : « objet:quantité » par ligne. compact : bouton « + » d'une ligne du tableau. */
export function AddToShopping({ lines, label, compact = false }: { lines: readonly string[]; label: string; compact?: boolean }) {
  const [state, action, pending] = useActionState(addShoppingAction, {});
  return (
    <form action={action} className={compact ? "inline-flex items-center gap-1.5" : "flex flex-wrap items-center gap-2"}>
      <input type="hidden" name="source" value="Commissions" />
      {lines.map((line) => (
        <input key={line} type="hidden" name="line" value={line} />
      ))}
      {compact ? (
        <button className="badge hover:text-gold" type="submit" disabled={pending} aria-label={label} title={label}>
          {pending ? "Ajout…" : state.saved ? "✓ Achats" : "+ Achats"}
        </button>
      ) : (
        <button className="button" type="submit" disabled={pending}>
          {pending ? "Ajout…" : label}
        </button>
      )}
      {compact ? state.error && <Status state={state} /> : <Status state={state} link={{ href: "/shopping", label: "Voir la liste" }} />}
    </form>
  );
}

export type TrackCharacter = { id: number; name: string; class: string | null };

/** Suit les commissions du plan aujourd'hui (page Listes), pour les personnages cochés. */
export function TrackPlanForm({ writIds, characters, chosen }: { writIds: readonly number[]; characters: readonly TrackCharacter[]; chosen: readonly number[] }) {
  const [state, action, pending] = useActionState(trackWritsAction, {});
  const selected = new Set(chosen);
  return (
    <form action={action} className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {writIds.map((writId) => (
        <input key={writId} type="hidden" name="writ" value={writId} />
      ))}
      <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <legend className="sr-only">Personnages qui rendent les commissions</legend>
        {characters.map((character) => (
          <label key={character.id} className="inline-flex items-center gap-1.5 text-sm" data-class={classKey(character.class)}>
            <input type="checkbox" name="characters" value={character.id} defaultChecked={selected.has(character.id)} />
            <span className="class-text font-semibold">{character.name}</span>
          </label>
        ))}
      </fieldset>
      <button className="button" type="submit" disabled={pending || writIds.length === 0}>
        {pending ? "Ajout…" : "Suivre aujourd'hui"}
      </button>
      <Status state={state} link={{ href: "/checklists", label: "Voir les listes" }} />
    </form>
  );
}
