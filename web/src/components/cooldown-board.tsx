"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { CooldownBoard as Board, CooldownRow } from "@/lib/professions/board";
import { STATE_LABELS, STATE_TONES } from "@/lib/professions/engine";
import {
  AVAILABILITY_LABELS,
  countRows,
  expiresMs,
  filterOptions,
  filterRows,
  formatCountdown,
  NO_BOARD_FILTER,
  SORT_LABELS,
  sortRows,
  stateOf,
  type Availability,
  type BoardFilter,
  type BoardSort,
} from "@/lib/professions/view";
import { classKey, formatDateTime, formatDuration, formatRelative } from "@/lib/wow/format";
import { ScrollRegion } from "./scroll-region";
import { GameIcon, Money, ProfessionIcon, StatTile } from "./ui";

/** Libellé de Craft Tracker et nom d'objet comparés sans casse ni accents (« Étoffe lunaire », « Etoffe lunaire »). */
const sameText = new Intl.Collator("fr", { sensitivity: "base" });

export type ProfessionCount = { skillLine: number; name: string; characters: number };

/**
 * Centre de contrôle des cooldowns de métier, sur l'accueil. Les états et compteurs sont recalculés
 * chaque seconde dans le navigateur à partir des heures de fin : un cooldown passe de lui-même de « en
 * recharge » à « bientôt », puis à « disponible », sans recharger la page.
 */
export function CooldownBoard({
  board,
  now: serverNow,
  professions = [],
  compact = false,
}: {
  board: Board;
  now: string;
  professions?: ProfessionCount[];
  /** Fiche d'un personnage : le tableau seul, sans indicateurs ni filtres. */
  compact?: boolean;
}) {
  const [nowMs, setNowMs] = useState(() => Date.parse(serverNow));
  const [filter, setFilter] = useState<BoardFilter>(NO_BOARD_FILTER);
  const [sort, setSort] = useState<BoardSort>("state");
  const soon = board.options.soonSeconds;

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  const options = useMemo(() => filterOptions(board.rows), [board.rows]);
  const counts = countRows(board.rows, nowMs, soon);
  const shown = sortRows(filterRows(board.rows, filter, nowMs, soon), sort, nowMs, soon);
  const active = JSON.stringify(filter) !== JSON.stringify(NO_BOARD_FILTER);
  const update = (changes: Partial<BoardFilter>) => setFilter((current) => ({ ...current, ...changes }));
  const now = new Date(nowMs);

  return (
    <section aria-labelledby="cooldowns-title" className="mb-10">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="cooldowns-title" className="eyebrow">
          {compact ? "Cooldowns de métier" : "Centre de contrôle des métiers"}
        </h2>
        <p className="text-xs text-muted">
          {board.trackerSeenAt ? (
            <>
              Craft Tracker :{" "}
              <time dateTime={board.trackerSeenAt} title={formatDateTime(board.trackerSeenAt)} className="text-text">
                {formatRelative(board.trackerSeenAt, now)}
              </time>{" "}
              ({board.trackedAccounts} compte{board.trackedAccounts > 1 ? "s" : ""})
            </>
          ) : (
            "Aucun fichier Craft Tracker reçu"
          )}
          {board.market && (
            <>
              {" "}
              · prix : {board.market.label}
              {board.market.lastDay ? `, relevés du ${board.market.lastDay}` : ""}
            </>
          )}
        </p>
      </div>

      {!compact && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Cooldowns disponibles" value={counts.ready} tone={counts.ready > 0 ? "ok" : undefined} hint={counts.attention > 0 ? `${counts.attention} à vérifier` : undefined} />
          <StatTile label="En recharge" value={counts.cooling} hint={`${counts.withinDay} disponible${counts.withinDay > 1 ? "s" : ""} sous 24 h`} />
          <StatTile label="Bénéfice disponible" value={<Money copper={counts.readyProfit} />} hint="cooldowns disponibles et rentables" />
          <StatTile
            label="Crafts réalisables"
            value={board.craftableNow ?? "—"}
            hint={board.craftableNow === null ? "aucun prix reçu" : "recettes faisables avec vos stocks"}
          />
          <StatTile label="Potentiel sur 7 jours" value={<Money copper={board.profit7} />} hint={board.profit7 === null ? "aucun cycle encore mesuré" : "estimation au rythme le plus soutenu observé"} />
          <StatTile label="Potentiel sur 30 jours" value={<Money copper={board.profit30} />} hint={board.profit30 === null ? "aucun cycle encore mesuré" : "estimation au rythme le plus soutenu observé"} />
          <StatTile label="Disponibles sous 24 h" value={counts.withinDay + counts.ready} hint="disponibles maintenant compris" />
          <StatTile
            label="Personnages artisans"
            value={new Set(board.rows.map((row) => row.characterId)).size}
            hint={`avec au moins un cooldown suivi`}
          />
          <Link href="/production" prefetch={false} className="col-span-2 text-sm text-gold hover:underline md:col-span-4">
            Plan du jour, liste de courses et choix des recettes : page Production
          </Link>
        </div>
      )}

      {professions.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-2" aria-label="Personnages par métier">
          {professions.map((profession) => (
            <li key={profession.skillLine}>
              <Link href={`/professions?profession=${profession.skillLine}`} prefetch={false} className="badge hover:border-gold">
                <ProfessionIcon skillLine={profession.skillLine} size={16} />
                {profession.name} <span className="tabular-nums text-muted">{profession.characters}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {board.rows.length === 0 ? (
        <div className="panel px-5 py-4 text-sm text-muted">
          Aucun cooldown de métier relevé. Avec l&apos;addon <span className="text-text">Craft Tracker</span>, ouvrez la fenêtre de chaque métier à
          cooldown (alchimie, couture…) puis tapez <code className="text-text">/reload</code> : l&apos;agent envoie le fichier dès qu&apos;il est écrit.
          Les données ne sont jamais en temps réel : le jeu n&apos;écrit ses fichiers qu&apos;à la déconnexion ou au <code>/reload</code>.
        </div>
      ) : (
        <>
          {!compact && (
            <div className="mb-3 flex flex-wrap items-end gap-2" role="group" aria-label="Filtres des cooldowns">
              <input
                className="field min-w-40 flex-1 sm:w-auto"
                type="search"
                placeholder="Personnage"
                aria-label="Filtrer par personnage"
                value={filter.character}
                maxLength={40}
                onChange={(event) => update({ character: event.target.value })}
              />
              <Select label="Compte" value={filter.account === null ? "" : String(filter.account)} onChange={(value) => update({ account: value === "" ? null : Number(value) })}>
                {options.accounts.map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </Select>
              {options.realms.length > 1 && (
                <Select label="Serveur" value={filter.realm ?? ""} onChange={(value) => update({ realm: value === "" ? null : value })}>
                  {options.realms.map((realm) => (
                    <option key={realm} value={realm}>
                      {realm}
                    </option>
                  ))}
                </Select>
              )}
              <Select
                label="Métier"
                value={filter.profession === null ? "" : String(filter.profession)}
                onChange={(value) => update({ profession: value === "" ? null : value === "none" ? "none" : Number(value) })}
              >
                {options.professions.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              <Select label="Cooldown" value={filter.group ?? ""} onChange={(value) => update({ group: value === "" ? null : value })}>
                {options.groups.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </Select>
              <select className="field w-full sm:w-auto" aria-label="Filtrer par disponibilité" value={filter.availability} onChange={(event) => update({ availability: event.target.value as Availability })}>
                {(Object.keys(AVAILABILITY_LABELS) as Availability[]).map((key) => (
                  <option key={key} value={key}>
                    {key === "all" ? "Toutes disponibilités" : AVAILABILITY_LABELS[key]}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-sm text-muted">
                <input type="checkbox" checked={filter.profitableOnly} onChange={(event) => update({ profitableOnly: event.target.checked })} />
                Rentables seulement
              </label>
              <select className="field w-full sm:w-auto" aria-label="Trier par" value={sort} onChange={(event) => setSort(event.target.value as BoardSort)}>
                {(Object.keys(SORT_LABELS) as BoardSort[]).map((key) => (
                  <option key={key} value={key}>
                    Tri : {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
              {active && (
                <button type="button" className="button" onClick={() => setFilter(NO_BOARD_FILTER)}>
                  Tout afficher
                </button>
              )}
            </div>
          )}

          <ScrollRegion className="panel overflow-x-auto" label="Cooldowns de métier">
            <table className="data-table cooldown-table">
              <caption className="sr-only">
                Cooldowns de métier de tous les personnages : état, temps restant, composants et bénéfice estimé. {shown.length} ligne
                {shown.length > 1 ? "s" : ""}.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Cooldown</th>
                  <th scope="col">Personnage</th>
                  <th scope="col">Métier</th>
                  <th scope="col">État</th>
                  <th scope="col" className="num">
                    Temps restant
                  </th>
                  <th scope="col">Fin de recharge</th>
                  <th scope="col">Composants</th>
                  <th scope="col" className="num">
                    Coût
                  </th>
                  <th scope="col" className="num">
                    Vente nette
                  </th>
                  <th scope="col" className="num">
                    Bénéfice
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <Row key={row.key} row={row} nowMs={nowMs} soon={soon} />
                ))}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={10} className="text-center text-muted">
                      Aucun cooldown ne correspond aux filtres.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </ScrollRegion>
          <p className="mt-2 text-xs text-faint">
            Heures de Bruxelles. Une recharge en cours est certaine ; « disponible » suppose que le personnage ne s&apos;en est pas servi depuis le dernier fichier
            Craft Tracker reçu (« disponibilité estimée » sinon). « Probablement disponible » : Craft Tracker suit ce personnage et n&apos;a relevé aucune
            recharge en cours ; ouvrez la fenêtre du métier en jeu pour en être sûr. Bénéfice : vente nette (commission déduite) moins la valeur marchande des composants, même
            récoltés.
          </p>
        </>
      )}
    </section>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return (
    <select className="field w-full sm:w-auto" aria-label={`Filtrer par ${label.toLowerCase()}`} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{label} : tous</option>
      {children}
    </select>
  );
}

function Row({ row, nowMs, soon }: { row: CooldownRow; nowMs: number; soon: number }) {
  const state = stateOf(row, nowMs, soon);
  const end = expiresMs(row);
  const remaining = end === null ? null : end - nowMs;
  const missing = row.reagents.filter((line) => line.have < line.need);
  return (
    <tr className="cooldown-row" data-state={STATE_TONES[state]}>
      <th scope="row">
        <span className="flex items-center gap-2">
          <GameIcon src={row.iconUrl} size={28} className="rounded" />
          <span className="min-w-0">
            <span className="block font-semibold">{row.groupLabel}</span>
            {row.outputName && sameText.compare(row.outputName, row.groupLabel) !== 0 && (
              <span className="block text-xs text-muted">
                {row.outputQuantity && row.outputQuantity > 1 ? `${row.outputQuantity} × ` : ""}
                {row.outputName}
                {row.alternatives > 0 && ` · ${row.alternatives} autre${row.alternatives > 1 ? "s" : ""} recette${row.alternatives > 1 ? "s" : ""}`}
              </span>
            )}
          </span>
        </span>
      </th>
      <td data-class={classKey(row.characterClass)}>
        <Link href={`/characters/${row.characterId}`} prefetch={false} className="font-semibold class-text hover:underline">
          {row.characterName}
        </Link>
        <span className="block text-xs text-muted">
          {row.accountLabel}
          {row.realm ? ` · ${row.realm}` : ""}
        </span>
      </td>
      <td>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <ProfessionIcon skillLine={row.skillLine} size={18} />
          {row.professionName ?? "—"}
        </span>
        {row.professionRank !== null && (
          <span className="block text-xs tabular-nums text-muted">
            {row.professionRank} / {row.professionMax ?? "—"}
          </span>
        )}
      </td>
      <td>
        <span className="badge whitespace-nowrap" data-tone={STATE_TONES[state]}>
          {STATE_LABELS[state]}
        </span>
      </td>
      <td className="num whitespace-nowrap">{remaining === null ? "—" : remaining > 0 ? formatCountdown(remaining) : "—"}</td>
      <td className="whitespace-nowrap">
        {row.expiresAt === null ? (
          "—"
        ) : (
          <time
            dateTime={row.expiresAt}
            title={row.durationSeconds ? `Recharge d'au moins ${formatDuration(row.durationSeconds)}` : undefined}
            className={remaining !== null && remaining <= 0 ? "text-muted" : undefined}
          >
            {remaining !== null && remaining <= 0 ? "depuis le " : ""}
            {formatDateTime(row.expiresAt)}
          </time>
        )}
      </td>
      <td className="text-xs">
        {row.reagents.length === 0 ? (
          <span className="text-muted">inconnus</span>
        ) : missing.length === 0 ? (
          <span className="text-ok">tous en stock</span>
        ) : (
          <ul>
            {missing.map((line) => (
              <li key={line.itemId} className="whitespace-nowrap text-danger">
                {line.name} : {line.have} / {line.need}
              </li>
            ))}
          </ul>
        )}
      </td>
      <td className="num">
        <Money copper={row.costCopper} />
      </td>
      <td className="num">
        <Money copper={row.saleCopper} />
      </td>
      <td className="num">
        <Money copper={row.profitCopper} />
        {row.profitPerDayCopper !== null && (
          <span className="block text-xs text-muted" title={`Au rythme le plus soutenu observé : une utilisation toutes les ${formatDuration(row.cycleSeconds)}`}>
            <Money copper={row.profitPerDayCopper} /> / jour
          </span>
        )}
      </td>
    </tr>
  );
}
