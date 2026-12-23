"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CooldownRow } from "@/lib/professions/board";
import { STATE_LABELS, STATE_TONES, type CooldownState } from "@/lib/professions/engine";
import { expiresMs, formatCountdown, stateOf } from "@/lib/professions/view";
import type { WatchedEntry } from "@/lib/professions/watched";
import { classKey, formatDateTime } from "@/lib/wow/format";
import { GameIcon } from "./ui";

// Cooldowns suivis (étoffe lunaire, barre d'arcanite… réglables dans Paramètres) : le panneau de
// l'accueil et de la page Comptes, et les pastilles de chaque personnage. États et comptes à rebours
// recalculés chaque seconde à partir des heures de fin, comme le tableau des cooldowns.

/** États où le cooldown peut être lancé. */
const AVAILABLE: ReadonlySet<CooldownState> = new Set(["ready", "estimated", "missing"]);

/** Heure du navigateur, partie de celle du serveur : premier rendu identique des deux côtés. */
function useNow(serverNow: string): number {
  const [nowMs, setNowMs] = useState(() => Date.parse(serverNow));
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  return nowMs;
}

/** Disponibles d'abord, puis probables, puis la fin de recharge la plus proche ; données inconnues en dernier. */
function byNext(rows: readonly CooldownRow[], nowMs: number, soonSeconds: number): CooldownRow[] {
  const rank = (row: CooldownRow) => {
    const state = stateOf(row, nowMs, soonSeconds);
    return AVAILABLE.has(state) ? 0 : state === "likely" ? 1 : state === "soon" || state === "cooldown" ? 2 : 3;
  };
  return [...rows].sort((a, b) => rank(a) - rank(b) || (expiresMs(a) ?? Number.MAX_SAFE_INTEGER) - (expiresMs(b) ?? Number.MAX_SAFE_INTEGER));
}

/** « dans 2 j 4 h », « depuis 3 h 10 min », ou rien quand la fin est inconnue. */
function timing(row: CooldownRow, state: CooldownState, nowMs: number): string | null {
  const end = expiresMs(row);
  if (end === null) return null;
  if (end > nowMs) return formatCountdown(end - nowMs);
  return AVAILABLE.has(state) ? `depuis ${formatCountdown(nowMs - end)}` : null;
}

export type WatchedNotices = {
  /** Webhook enregistré et événements cochés. */
  soon: boolean;
  ready: boolean;
  minutes: number;
};

const minutesLabel = (minutes: number) => (minutes % 60 === 0 ? `${minutes / 60} h` : `${minutes} min`);

export function WatchedCooldownsPanel({
  entries,
  now: serverNow,
  soonSeconds,
  notices,
}: {
  entries: WatchedEntry[];
  now: string;
  soonSeconds: number;
  notices: WatchedNotices;
}) {
  const nowMs = useNow(serverNow);
  if (entries.length === 0) return null;
  const ready = entries.reduce((total, entry) => total + entry.rows.filter((row) => AVAILABLE.has(stateOf(row, nowMs, soonSeconds))).length, 0);

  return (
    <section aria-labelledby="watched-cooldowns-title" className="mb-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="watched-cooldowns-title" className="eyebrow">
          Cooldowns suivis
          {ready > 0 && (
            <span className="badge ml-2 align-middle" data-tone="ok">
              {ready} disponible{ready > 1 ? "s" : ""}
            </span>
          )}
        </h2>
        <p className="text-xs text-muted">
          {notices.soon || notices.ready ? (
            <>
              Téléphone :{" "}
              <span className="text-text">
                {[notices.soon && `rappel ${minutesLabel(notices.minutes)} avant`, notices.ready && "à la disponibilité"].filter(Boolean).join(" et ")}
              </span>
            </>
          ) : (
            "Aucune notification sur le téléphone"
          )}
          {" · "}
          <Link href="/settings#cooldowns-suivis" prefetch={false} className="text-gold hover:underline">
            Régler
          </Link>
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {entries.map((entry) => (
          <article key={entry.spellId} className="panel p-4" data-featured={entry.rows.some((row) => AVAILABLE.has(stateOf(row, nowMs, soonSeconds))) || undefined}>
            <h3 className="display flex items-center gap-2.5 text-lg font-bold text-gold">
              {entry.iconUrl && <GameIcon src={entry.iconUrl} size={32} className="rounded" />}
              <span className="min-w-0 flex-1 truncate">{entry.label}</span>
              <span className="text-xs font-normal text-muted">
                {entry.rows.length} personnage{entry.rows.length > 1 ? "s" : ""}
              </span>
            </h3>
            {entry.rows.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                Aucun personnage relevé. Avec Craft Tracker, ouvrez la fenêtre du métier puis tapez <code className="text-text">/reload</code>.
              </p>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {byNext(entry.rows, nowMs, soonSeconds).map((row) => {
                  const state = stateOf(row, nowMs, soonSeconds);
                  const when = timing(row, state, nowMs);
                  return (
                    <li key={row.key} className="watched-row flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded py-1.5 pl-3 pr-2" data-state={STATE_TONES[state]}>
                      <span className="min-w-0" data-class={classKey(row.characterClass)}>
                        <Link href={`/characters/${row.characterId}`} prefetch={false} className="font-semibold class-text hover:underline">
                          {row.characterName}
                        </Link>
                        <span className="block text-xs text-muted">
                          {row.accountLabel}
                          {row.realm ? ` · ${row.realm}` : ""}
                        </span>
                      </span>
                      <span className="flex flex-col items-end gap-0.5 text-right">
                        <span className="flex items-center gap-2">
                          {when && !AVAILABLE.has(state) && <span className="text-base font-semibold tabular-nums">{when}</span>}
                          <span className="badge" data-tone={STATE_TONES[state]}>
                            {STATE_LABELS[state]}
                          </span>
                        </span>
                        {row.expiresAt && (
                          <time dateTime={row.expiresAt} className="text-xs text-muted">
                            {AVAILABLE.has(state) ? (when ?? "") : `le ${formatDateTime(row.expiresAt)}`}
                          </time>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

/** Pastilles des cooldowns suivis d'un personnage (page Comptes). */
export function WatchedChips({ items, now: serverNow, soonSeconds }: { items: { row: CooldownRow; label: string; iconUrl: string }[]; now: string; soonSeconds: number }) {
  const nowMs = useNow(serverNow);
  if (items.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Cooldowns suivis">
      {items.map(({ row, label, iconUrl }) => {
        const state = stateOf(row, nowMs, soonSeconds);
        const when = timing(row, state, nowMs);
        return (
          <li key={row.key}>
            <span
              className="badge"
              data-tone={STATE_TONES[state]}
              title={row.expiresAt ? `${label} : ${STATE_LABELS[state].toLowerCase()}, fin de recharge le ${formatDateTime(row.expiresAt)}` : `${label} : ${STATE_LABELS[state].toLowerCase()}`}
            >
              <GameIcon src={iconUrl} size={16} className="rounded-sm" />
              {label}
              <span className="font-normal tabular-nums">
                {state === "ready" ? "prêt" : AVAILABLE.has(state) ? STATE_LABELS[state].toLowerCase() : (when ?? STATE_LABELS[state].toLowerCase())}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
