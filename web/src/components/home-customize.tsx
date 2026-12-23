"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { DEFAULT_HOME_LAYOUT, HOME_BLOCKS, type HomeBlockId, type HomeLayout, isDefaultLayout, moveBlock } from "@/lib/dashboard/home-layout";
import { saveHomeLayoutAction } from "@/lib/preferences/actions";

const LABELS = new Map<HomeBlockId, string>(HOME_BLOCKS.map((block) => [block.id, block.label]));

function Arrow({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={up ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"} />
    </svg>
  );
}

/** Bouton de l'accueil : ordre et visibilité des blocs, enregistrés pour le compte sur tous ses appareils. */
export function HomeCustomize({ layout }: { layout: HomeLayout }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(layout);
  const [error, setError] = useState<string | null>(null);
  const [moved, setMoved] = useState("");
  const [pending, startTransition] = useTransition();

  const open = () => {
    setDraft(layout);
    setError(null);
    setMoved("");
    dialog.current?.showModal();
  };
  const move = (id: HomeBlockId, step: -1 | 1) => {
    const order = moveBlock(draft.order, id, step);
    setDraft({ ...draft, order });
    setMoved(`${LABELS.get(id)} : position ${order.indexOf(id) + 1} sur ${order.length}`);
  };
  const toggle = (id: HomeBlockId, visible: boolean) =>
    setDraft({ ...draft, hidden: visible ? draft.hidden.filter((entry) => entry !== id) : [...draft.hidden, id] });
  const save = () =>
    startTransition(async () => {
      setError(null);
      try {
        await saveHomeLayoutAction(draft);
        dialog.current?.close();
      } catch (thrown) {
        // Session expirée : la redirection vers la connexion passe par une exception de Next.js.
        unstable_rethrow(thrown);
        setError("Serveur injoignable. Réessayez.");
      }
    });

  return (
    <>
      <button type="button" className="button" onClick={open}>
        Personnaliser
      </button>
      <dialog
        ref={dialog}
        className="search-dialog home-dialog"
        aria-labelledby="home-customize-title"
        onClick={(event) => {
          // Clic sur le fond : la cible est la fenêtre elle-même, pas son contenu.
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="search-dialog-frame">
          <div className="border-b border-line px-5 py-4 text-left">
            <h2 id="home-customize-title" className="display text-lg font-bold text-gold">
              Personnaliser l&apos;accueil
            </h2>
            <p className="mt-1 text-sm text-muted">Décochez un bloc pour le masquer, déplacez-le avec les flèches. Même disposition sur tous vos appareils.</p>
          </div>
          <ul className="flex-1 overflow-y-auto px-3 py-2">
            {draft.order.map((id, index) => {
              const label = LABELS.get(id)!;
              const visible = !draft.hidden.includes(id);
              return (
                <li key={id} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-white/5">
                  <label className={`flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3 text-left text-sm ${visible ? "" : "text-muted"}`}>
                    <input type="checkbox" checked={visible} onChange={(event) => toggle(id, event.target.checked)} />
                    {label}
                  </label>
                  {/* aria-disabled plutôt que disabled : le bouton garde le focus en bout de liste. */}
                  <button type="button" className="move-button" aria-label={`Monter ${label}`} aria-disabled={index === 0} onClick={() => move(id, -1)}>
                    <Arrow up />
                  </button>
                  <button type="button" className="move-button" aria-label={`Descendre ${label}`} aria-disabled={index === draft.order.length - 1} onClick={() => move(id, 1)}>
                    <Arrow up={false} />
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="sr-only" role="status">
            {moved}
          </p>
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
            <button type="button" className="button" data-variant="primary" disabled={pending} onClick={save}>
              {pending ? "Enregistrement…" : "Enregistrer"}
            </button>
            <button type="button" className="button" onClick={() => dialog.current?.close()}>
              Annuler
            </button>
            <button type="button" className="button ml-auto" disabled={isDefaultLayout(draft)} onClick={() => setDraft(DEFAULT_HOME_LAYOUT)}>
              Disposition d&apos;origine
            </button>
            {error && (
              <p role="alert" className="basis-full text-sm text-danger">
                {error}
              </p>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
