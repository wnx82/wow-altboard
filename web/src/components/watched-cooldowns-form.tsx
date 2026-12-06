"use client";

import { startTransition, useActionState } from "react";
import type { WatchedCooldownsState } from "@/lib/professions/watched-actions";
import { ProfessionIcon } from "./ui";

type SaveAction = (previous: WatchedCooldownsState, formData: FormData) => Promise<WatchedCooldownsState>;

export type WatchedChoice = { spellId: number; label: string; hint: string | null; skillLine: number | null };

const minutesLabel = (minutes: number) => (minutes % 60 === 0 ? `${minutes / 60} h` : minutes > 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`);

/**
 * Cooldowns suivis (cases par sort) et délai du rappel. Envoi sans la remise à zéro automatique du
 * formulaire : un select garderait sa valeur d'origine, pas celle enregistrée.
 */
export function WatchedCooldownsForm({
  action,
  choices,
  selected,
  noticeMinutes,
  minuteChoices,
}: {
  action: SaveAction;
  choices: WatchedChoice[];
  selected: number[];
  noticeMinutes: number;
  minuteChoices: readonly number[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const minutes = minuteChoices.includes(noticeMinutes) ? minuteChoices : [...minuteChoices, noticeMinutes].sort((a, b) => a - b);

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <fieldset>
        <legend className="eyebrow">Cooldowns suivis</legend>
        {choices.length === 0 ? (
          <p className="mt-1.5 text-sm text-muted">Aucun cooldown de métier connu : ils apparaissent au premier fichier Craft Tracker reçu.</p>
        ) : (
          <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {choices.map((choice) => (
              <label key={choice.spellId} className="flex items-start gap-2 text-sm">
                <input className="mt-1" type="checkbox" name="spells" value={choice.spellId} defaultChecked={selected.includes(choice.spellId)} />
                <ProfessionIcon skillLine={choice.skillLine} size={18} />
                <span className="min-w-0">
                  {choice.label}
                  {choice.hint && <span className="block text-xs text-muted">{choice.hint}</span>}
                </span>
              </label>
            ))}
          </div>
        )}
        <p className="mt-1.5 text-xs text-faint">
          Mis en avant sur l&apos;accueil et la page Comptes ; seuls notifiés (rappel, disponible, inutilisé). Le résumé du matin couvre tous les cooldowns.
        </p>
      </fieldset>
      <label className="block">
        <span className="eyebrow">Rappel avant la fin de la recharge</span>
        <select className="field mt-1.5 block w-auto" name="noticeMinutes" defaultValue={noticeMinutes}>
          {minutes.map((value) => (
            <option key={value} value={value}>
              {minutesLabel(value)} avant
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button className="button" data-variant="primary" type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </button>
        <span className="text-sm" role="status">
          {state.error && <span className="text-danger">{state.error}</span>}
          {state.saved && <span className="text-ok">Enregistré.</span>}
        </span>
      </div>
    </form>
  );
}
