import Link from "next/link";
import { PLAY_NOW_SHOWN, type PlaySuggestion } from "@/lib/dashboard/play-now";
import { classKey } from "@/lib/wow/format";
import { ClassAvatar } from "./ui";

/** Bloc « Qui jouer maintenant » : les personnages à connecter en premier, déjà classés (voir playNow). */
export function PlayNowPanel({ suggestions }: { suggestions: PlaySuggestion[] }) {
  const shown = suggestions.slice(0, PLAY_NOW_SHOWN);
  const others = suggestions.length - shown.length;
  return (
    <section className="mb-8" aria-labelledby="play-now-title">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="play-now-title" className="eyebrow text-gold">
          Qui jouer maintenant
        </h2>
        <p className="text-xs text-muted">Cooldowns, repos, courrier et listes, d&apos;après les derniers relevés</p>
      </div>
      {shown.length === 0 ? (
        <p className="panel px-5 py-4 text-sm text-muted">Rien ne presse : aucun cooldown prêt, courrier à récupérer, tâche en attente ni gros repos.</p>
      ) : (
        <ol className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map(({ character, reasons }, index) => (
            <li key={character.id} className="panel flex gap-3 p-4" data-class={classKey(character.class)} data-featured={index === 0 || undefined}>
              <ClassAvatar name={character.name} classToken={character.class} size="sm" />
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-semibold leading-tight">
                  <Link href={`/characters/${character.id}`} prefetch={false} className="class-text hover:underline">
                    {character.name}
                  </Link>
                  {character.level !== null && <span className="text-sm font-normal text-muted"> · niveau {character.level}</span>}
                </h3>
                <p className="truncate text-xs text-muted">{character.account.label}</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {reasons.map((reason) => (
                    <li key={reason.kind} className="max-w-full">
                      <Link href={reason.href} prefetch={false} className="badge play-reason" data-tone={reason.tone}>
                        {reason.text}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      )}
      {others > 0 && (
        <p className="mt-2 text-xs text-muted">
          Et {others} autre{others > 1 ? "s" : ""} personnage{others > 1 ? "s" : ""}, moins pressant{others > 1 ? "s" : ""}.
        </p>
      )}
    </section>
  );
}
