"use client";

import { useState } from "react";
import type { GearSlotId } from "@/lib/wow/bis/guide";
import { firstToDo, layoutSheet, ringArcs, sheetCounts, type SheetColumn, type SheetCount, type SheetState, STATE_LABELS } from "@/lib/wow/bis/sheet";
import { type BisContext, ItemLevel, levelOf } from "./bis-parts";
import { ItemIcon, TOOLTIP_ID } from "./item-slots";

// Un set BiS sur la fiche d'équipement du jeu : une case par emplacement avec son état, l'avancement et
// le détail de la case choisie au centre. Sur un petit écran, le détail s'ouvre sous la case touchée.

export type SheetCell = {
  id: string;
  slot: GearSlotId;
  label: string;
  state: SheetState;
  /** Objet de la case ; null quand rien n'est conseillé. itemKey ouvre la bulle. */
  item: { itemKey: string; name: string; quality: number | null; icon: string | null } | null;
  /** Une ligne sous le nom : provenance, gain, détenteur… Sans objet, elle dit pourquoi. */
  note?: React.ReactNode;
  /** Enchantement retenu pour la pièce, en une ligne. */
  enchant?: string;
  /** Pièce choisie par l'utilisateur à la place du conseil. */
  chosen?: boolean;
};

/** Mots de chaque état ; une vue peut les remplacer, et ne montrer que ceux qui la concernent. */
export type SheetWords = { states: Partial<Record<SheetState, string>>; legend: Partial<Record<SheetCount["state"], string>> };
const WORDS: SheetWords = { states: STATE_LABELS, legend: { worn: "Portées", held: "À équiper", transfer: "À recevoir d'un autre", missing: "À obtenir" } };

const COLUMNS: readonly { column: SheetColumn; label: string }[] = [
  { column: "left", label: "Armure, côté gauche" },
  { column: "right", label: "Armure, côté droit" },
  { column: "weapons", label: "Armes" },
];

/**
 * title et controls : en-tête du panneau ; facts : précisions sous l'avancement. detail rend le contenu
 * d'une case ; son deuxième argument distingue les bulles du centre de celles ouvertes sous une case.
 */
export function BisSheet({
  title,
  subtitle,
  controls,
  cells,
  facts,
  words = WORDS,
  context,
  detail,
}: {
  title: string;
  subtitle: React.ReactNode;
  controls?: React.ReactNode;
  cells: SheetCell[];
  facts?: React.ReactNode;
  words?: SheetWords;
  context: BisContext;
  detail: (cellId: string, scope: string) => React.ReactNode;
}) {
  const [picked, setPicked] = useState<{ id: string; open: boolean } | null>(null);
  // La case d'arrivée est retenue : choisir un autre objet change son état, et ne doit pas ouvrir une autre case.
  const [arrival] = useState(() => firstToDo(cells)?.id);
  // Une case choisie qui n'existe plus (autre liste, autre contenu) rend la main au choix d'arrivée.
  const chosen = cells.find((cell) => cell.id === picked?.id) ?? null;
  const current = chosen ?? cells.find((cell) => cell.id === arrival) ?? firstToDo(cells);
  const columns = layoutSheet(cells);

  return (
    <section className="panel bis-sheet" aria-label={title}>
      <header className="bis-sheet-head">
        <div className="min-w-0">
          <h2 className="display text-xl font-bold text-gold">{title}</h2>
          <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
        </div>
        {controls}
      </header>
      <div className="bis-doll">
        <div className="bis-center">
          <Progress counts={sheetCounts(cells)} legend={words.legend} />
          {facts}
          {current && (
            <div className="bis-detail max-lg:hidden" role="group" aria-label={`Détail : ${current.label}`}>
              {detail(current.id, "centre")}
            </div>
          )}
        </div>
        {COLUMNS.map(({ column, label }) => (
          <ul key={column} className="bis-column" data-column={column} aria-label={label}>
            {columns[column].map((cell) => {
              const open = chosen?.id === cell.id && picked?.open === true;
              return (
                <li key={cell.id}>
                  <Slot
                    cell={cell}
                    stateLabel={words.states[cell.state] ?? STATE_LABELS[cell.state]}
                    current={current?.id === cell.id}
                    open={open}
                    context={context}
                    onPick={() => {
                      context.close();
                      setPicked({ id: cell.id, open: !open });
                    }}
                  />
                  {open && (
                    <div className="bis-detail lg:hidden" role="group" aria-label={`Détail : ${cell.label}`}>
                      {detail(cell.id, "case")}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ))}
      </div>
    </section>
  );
}

/** Une case : icône au liseré de qualité, état, nom et provenance. Le survol montre la bulle, un clic choisit la case. */
function Slot({ cell, stateLabel, current, open, context, onPick }: { cell: SheetCell; stateLabel: string; current: boolean; open: boolean; context: BisContext; onPick: () => void }) {
  const { item } = cell;
  const slotId = `case:${cell.id}`;
  const events = item ? context.events(slotId, item.itemKey) : undefined;
  return (
    <button
      type="button"
      className="bis-slot"
      data-state={cell.state}
      data-quality={item?.quality ?? undefined}
      data-open={open || undefined}
      aria-pressed={current}
      aria-describedby={context.tip?.slotId === slotId ? TOOLTIP_ID : undefined}
      {...events}
      onClick={onPick}
    >
      {item ? (
        <span className="item-slot bis-slot-icon" data-quality={item.quality ?? undefined} aria-hidden="true">
          <ItemIcon name={item.icon} size={48} />
        </span>
      ) : (
        <span className="gear-empty bis-slot-icon" aria-hidden="true" />
      )}
      <span className="bis-slot-text">
        <span className="bis-slot-label">
          <span>
            {cell.label}
            {item && (
              <>
                {" · "}
                <ItemLevel level={levelOf(item.itemKey, context)} />
              </>
            )}
            {cell.chosen && (
              <span className="bis-star" title="Votre choix">
                {" "}
                ★<span className="sr-only"> votre choix</span>
              </span>
            )}
          </span>
          <span className="bis-state">{stateLabel}</span>
        </span>
        {item && <span className="bis-slot-name quality-text">{item.name}</span>}
        {cell.note && <span className="bis-slot-note">{cell.note}</span>}
        {cell.enchant && <span className="bis-slot-note text-ok">{cell.enchant}</span>}
      </span>
    </button>
  );
}

/** Anneau d'avancement et sa légende chiffrée. L'anneau double la légende : il est décoratif. */
function Progress({ counts, legend }: { counts: SheetCount[]; legend: SheetWords["legend"] }) {
  const total = counts.reduce((sum, { count }) => sum + count, 0);
  const worn = counts.find(({ state }) => state === "worn")?.count ?? 0;
  return (
    <div className="bis-progress">
      <div className="bis-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="43" className="bis-ring-track" />
          {ringArcs(counts).map(({ state, start, length }) => (
            <circle key={state} cx="50" cy="50" r="43" pathLength="100" data-state={state} strokeDasharray={`${length} ${100 - length}`} strokeDashoffset={-start} transform="rotate(-90 50 50)" />
          ))}
        </svg>
        <p>
          <strong>{worn}</strong>
          <span>sur {total}</span>
        </p>
      </div>
      <ul className="bis-legend">
        {counts.map(
          ({ state, count }) =>
            legend[state] && (
              <li key={state} data-state={state} data-none={count === 0 || undefined}>
                <span>{legend[state]}</span>
                <strong>{count}</strong>
              </li>
            ),
        )}
      </ul>
    </div>
  );
}

/** Objet principal du détail : grande icône, nom (la bulle au survol) et pastilles. */
export function DetailItem({ item, slotId, context, children }: { item: NonNullable<SheetCell["item"]>; slotId: string; context: BisContext; children?: React.ReactNode }) {
  return (
    <div className="bis-detail-item">
      <span className="item-slot bis-detail-icon" data-quality={item.quality ?? undefined} aria-hidden="true">
        <ItemIcon name={item.icon} size={64} />
      </span>
      <div className="min-w-0">
        <button
          type="button"
          className="quality-text text-left text-base font-semibold leading-snug hover:underline"
          data-quality={item.quality ?? undefined}
          aria-describedby={context.tip?.slotId === slotId ? TOOLTIP_ID : undefined}
          {...context.events(slotId, item.itemKey)}
        >
          {item.name}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <ItemLevel level={levelOf(item.itemKey, context)} />
          {children}
        </div>
      </div>
    </div>
  );
}

/** Bloc titré du détail (« Porté », « En attendant », « Enchantement »). */
export function DetailBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bis-block">
      <h3 className="eyebrow">{title}</h3>
      <div className="mt-1.5 text-xs">{children}</div>
    </div>
  );
}
