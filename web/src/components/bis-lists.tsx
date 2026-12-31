"use client";

import { getImageProps } from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { listLabel } from "@/lib/wow/bis/lists";
import { type ListEntry, type ListPlan, type ListRow, pickList, planList } from "@/lib/wow/bis/list-plan";
import type { CharacterBisView } from "@/lib/wow/bis/load";
import { sheetState, STATE_LABELS } from "@/lib/wow/bis/sheet";
import type { ItemSource } from "@/lib/wow/bis/sources";
import { formatRelative } from "@/lib/wow/format";
import { itemIconUrl } from "@/lib/wow/icons";
import { Enchantments } from "./bis-enchants";
import { type BisContext, StatusBadge, Worn } from "./bis-parts";
import { BisSheet, DetailBlock, DetailItem, type SheetCell } from "./bis-sheet";
import { ItemThumb, TOOLTIP_ID } from "./item-slots";
import { Meter } from "./ui";

const LIST_PARAM = "liste";
const percent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

/**
 * Listes BiS et pré-BiS de wowtbc.gg pour la spécialisation du personnage : d'où vient chaque pièce,
 * avec le portrait du boss, et une couleur par donjon ou raid dont viennent plusieurs pièces.
 */
export function BisListsView({ lists, context, now }: { lists: NonNullable<CharacterBisView["lists"]>; context: BisContext; now: Date }) {
  const { view } = context;
  const searchParams = useSearchParams();
  const [chosen, setChosen] = useState<string | null>(() => searchParams.get(LIST_PARAM));
  const list = pickList(lists.data, chosen);
  const fallback = pickList(lists.data, null);

  // replaceState : un réglage ne crée pas d'étape dans l'historique.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (list.id === fallback.id) params.delete(LIST_PARAM);
    else params.set(LIST_PARAM, list.id);
    const search = params.toString() === "" ? "" : `?${params}`;
    if (search !== window.location.search) window.history.replaceState(null, "", `${window.location.pathname}${search}${window.location.hash}`);
  }, [list.id, fallback.id]);

  const plan = useMemo(
    () =>
      planList({
        lists: lists.data,
        list,
        character: view.character,
        equipped: view.equipped,
        holdings: view.holdings,
        specs: new Map(Object.entries(view.specs).map(([id, spec]) => [Number(id), spec])),
        now,
      }),
    [lists, list, view, now],
  );
  const { label, hint } = listLabel(list.id);
  const rows = new Map(plan.rows.map((row) => [row.slot.id, row]));
  const cells = plan.rows.map(({ slot, label: slotName, pick }): SheetCell => ({
    id: slot.id,
    slot: slot.slot,
    label: slotName,
    state: sheetState(pick?.status ?? null),
    item: pick && itemOf(pick, context),
    note: pick ? <SourceLine source={pick.source} tone={tone(pick, plan)} /> : "L'arme conseillée se tient à deux mains",
  }));

  return (
    <>
      <BisSheet
        title={`${label} · ${view.spec.label}`}
        subtitle={
          <>
            {hint}. Listes{" "}
            <a href={lists.url} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
              wowtbc.gg ↗
            </a>{" "}
            lues {formatRelative(lists.fetchedAt, now)}.
          </>
        }
        controls={
          <div className="segmented" role="radiogroup" aria-label="Liste">
            {lists.data.lists.map((option) => (
              <label key={option.id} className="segmented-option" title={listLabel(option.id).hint}>
                <input type="radio" className="sr-only" name="bis-list" value={option.id} checked={option.id === list.id} onChange={() => setChosen(option.id)} />
                <span>{listLabel(option.id).label}</span>
              </label>
            ))}
          </div>
        }
        cells={cells}
        context={context}
        detail={(id, scope) => {
          const row = rows.get(id);
          return row && <Detail key={id} row={row} scope={scope} plan={plan} context={context} names={lists.data.enchants} />;
        }}
      />

      <Origins plan={plan} context={context} />

      <p className="text-xs leading-relaxed text-faint">
        Classement de wowtbc.gg pour {view.spec.label}, au niveau 60. Les pourcentages sont l&apos;écart de valeur que ce site estime entre un autre choix et le
        premier. Une couleur réunit les pièces d&apos;un même donjon ou raid. Un objet réservé à l&apos;autre faction est écarté. Les noms encore sans traduction
        officielle restent en anglais.
      </p>
    </>
  );
}

/** Provenance en une ligne, le lieu dans sa couleur. */
function SourceLine({ source, tone }: { source: ItemSource; tone: number | undefined }) {
  return (
    <>
      {source.title}
      {source.detail && (
        <>
          {" · "}
          <span className="bis-place-text" data-group={tone}>
            {source.detail}
          </span>
        </>
      )}
    </>
  );
}

/** « Où aller » : une carte par donjon, raid ou zone, avec les boss et ce qui y manque ; le reste à part. */
function Origins({ plan, context }: { plan: ListPlan; context: BisContext }) {
  return (
    <section aria-labelledby="bis-origins">
      <h2 id="bis-origins" className="display mb-3 mt-2 text-lg font-bold text-gold">
        Où aller
      </h2>
      <div className="bis-origins">
        {plan.groups.map((group) => (
          <article key={group.place.key} className="panel bis-origin" data-group={group.tone ?? undefined}>
            <OriginHead title={group.place.label} subtitle={group.place.english === group.place.label ? null : group.place.english} entries={group.entries} />
            <OriginList entries={group.entries} context={context} />
          </article>
        ))}
        {plan.elsewhere.length > 0 && (
          <article className="panel bis-origin" data-wide="">
            <OriginHead title="Hors donjon et raid" subtitle="artisanat, quêtes, réputations, marchands" entries={plan.elsewhere} />
            <OriginList entries={plan.elsewhere} context={context} withDetail />
          </article>
        )}
      </div>
    </section>
  );
}

function OriginHead({ title, subtitle, entries }: { title: string; subtitle: string | null; entries: ListPlan["elsewhere"] }) {
  const done = entries.filter(({ entry }) => entry.status.kind === "equipped").length;
  return (
    <header className="bis-origin-head">
      <h3>
        {title}
        {subtitle && <span>{subtitle}</span>}
      </h3>
      <p>
        <strong>{done}</strong> / {entries.length} portée{entries.length > 1 ? "s" : ""}
      </p>
      <Meter value={done} max={entries.length} label={`Pièces portées, ${title}`} tone="income" />
    </header>
  );
}

/** Une ligne par boss ou provenance, avec les emplacements qu'elle remplit. */
function OriginList({ entries, context, withDetail }: { entries: ListPlan["elsewhere"]; context: BisContext; withDetail?: boolean }) {
  const bySource = new Map<string, { source: ItemSource; entries: ListPlan["elsewhere"] }>();
  for (const line of entries) {
    const { source } = line.entry;
    const key = `${source.kind}:${source.title}:${source.detail}`;
    const known = bySource.get(key);
    if (known) known.entries.push(line);
    else bySource.set(key, { source, entries: [line] });
  }
  return (
    <ul className="bis-origin-list">
      {[...bySource].map(([key, { source, entries: lines }]) => (
        <li key={key}>
          <SourcePicture source={source} />
          <div className="min-w-0">
            <p className="text-sm font-semibold" title={source.english ?? undefined}>
              {source.title}
              {withDetail && source.detail && <span className="font-normal text-xs text-muted"> · {source.detail}</span>}
            </p>
            <ul className="mt-1 space-y-1">
              {lines.map(({ label, entry }) => {
                const item = itemOf(entry, context);
                const state = sheetState(entry.status);
                return (
                  <li key={label} className="bis-origin-item" data-state={state}>
                    <ItemThumb icon={item.icon} quality={item.quality} />
                    <span className="min-w-0">
                      <ItemName item={item} slotId={`origine:${label}`} context={context} className="text-xs font-medium" />
                      <span className="block text-[0.7rem] text-faint">
                        {label}
                        {state !== "missing" && <span className="bis-state"> · {STATE_LABELS[state]}</span>}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Nom français, qualité et icône d'un objet cité, tels que le site les connaît. */
function itemOf(entry: ListEntry, { view }: BisContext): NonNullable<SheetCell["item"]> {
  const itemKey = String(entry.itemId);
  const known = view.items[itemKey];
  return {
    itemKey,
    name: known?.name ?? entry.item?.name ?? `Objet n° ${entry.itemId}`,
    quality: known?.quality ?? entry.item?.quality ?? null,
    icon: known?.icon ?? entry.item?.icon ?? null,
  };
}

/** Nom d'un objet, qui ouvre sa bulle. */
function ItemName({ item, slotId, context, className }: { item: NonNullable<SheetCell["item"]>; slotId: string; context: BisContext; className: string }) {
  return (
    <button
      type="button"
      className={`quality-text text-left hover:underline ${className}`}
      data-quality={item.quality ?? undefined}
      aria-describedby={context.tip?.slotId === slotId ? TOOLTIP_ID : undefined}
      {...context.events(slotId, item.itemKey)}
    >
      {item.name}
    </button>
  );
}

function Delta({ value }: { value: number | null }) {
  if (value === null) return null;
  return (
    <span className="badge" data-tone={value > 0 ? "ok" : "muted"} title="Écart de valeur avec le premier choix, estimé par wowtbc.gg">
      {value === 0 ? "équivalent" : `${percent.format(value)} %`}
    </span>
  );
}

/** Détail d'un emplacement : l'objet et sa provenance, ce qui est porté, ce qui l'attend, l'enchantement et les autres choix. */
function Detail({ row, scope, plan, context, names }: { row: ListRow; scope: string; plan: ListPlan; context: BisContext; names: NonNullable<CharacterBisView["lists"]>["data"]["enchants"] }) {
  const { slot, pick, owned, others } = row;
  const gears = [...(pick ? [pick] : []), ...(owned ? [owned] : []), ...others].map((entry) => context.view.items[String(entry.itemId)]?.gear);
  const slotId = `liste:${scope}:${slot.id}`;
  return (
    <>
      <p className="bis-detail-label">{row.label}</p>
      <div className="bis-detail-top">
        {pick ? (
          <DetailItem item={itemOf(pick, context)} slotId={slotId} context={context}>
            <StatusBadge status={pick.status} context={context} />
            <Delta value={pick.delta} />
          </DetailItem>
        ) : (
          <p className="text-sm text-muted">Rien ici : l&apos;arme conseillée se tient à deux mains.</p>
        )}
        {pick && <Source source={pick.source} tone={tone(pick, plan)} />}
      </div>
      <div className="bis-blocks">
        <DetailBlock title="Porté aujourd'hui">
          <WornAt row={row} context={context} />
        </DetailBlock>
        {owned && (
          <DetailBlock title="En attendant, déjà possédé">
            <Choice entry={owned} slotId={`${slotId}:possede`} context={context} />
          </DetailBlock>
        )}
      </div>
      <Enchantments slot={slot.slot} gears={gears} recommended={slot.enchant} fallback={names[String(slot.enchant)]?.name} context={context} />
      {others.length > 0 && (
        <details className="gear-others">
          <summary>
            {others.length} autre{others.length > 1 ? "s" : ""} choix{pick ? "" : " avec une arme à une main"}
          </summary>
          <div className="mt-2 grid gap-2">
            {others.map((entry, index) => (
              <Choice key={`${entry.itemId}-${index}`} entry={entry} slotId={`${slotId}:${index}`} context={context} tone={tone(entry, plan)} withSource />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

const tone = (entry: ListEntry, plan: ListPlan) => (entry.source.place ? plan.tones.get(entry.source.place.key) : undefined);

/** Objet porté à la même place : le premier ou le second anneau, le premier ou le second bijou. */
function WornAt({ row, context }: { row: ListRow; context: BisContext }) {
  const worn = context.view.worn[row.slot.slot] ?? [];
  const place = /[12]$/.exec(row.slot.id)?.[0];
  return <Worn items={place ? worn.slice(Number(place) - 1, Number(place)) : worn} slot={row.slot.slot} context={context} />;
}

/** Un autre objet de la liste : vignette, nom (la bulle au survol), écart de valeur, où il est, et sa provenance en une ligne. */
function Choice({ entry, slotId, context, withSource, tone }: { entry: ListEntry; slotId: string; context: BisContext; withSource?: boolean; tone?: number }) {
  const item = itemOf(entry, context);
  return (
    <div className="flex items-start gap-2">
      <ItemThumb icon={item.icon} quality={item.quality} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <ItemName item={item} slotId={slotId} context={context} className="text-xs font-medium" />
          <Delta value={entry.delta} />
          <StatusBadge status={entry.status} context={context} />
        </p>
        {withSource && (
          <p className="text-xs text-faint" title={entry.source.english ?? undefined}>
            <SourceLine source={entry.source} tone={tone} />
          </p>
        )}
      </div>
    </div>
  );
}

function Source({ source, tone }: { source: ItemSource; tone: number | undefined }) {
  return (
    <div className="bis-source" data-group={tone}>
      <SourcePicture source={source} />
      <div className="min-w-0">
        <p className="text-sm font-semibold" title={source.english ?? undefined}>
          {source.title}
        </p>
        {source.detail && <p className="bis-place-text text-xs">{source.detail}</p>}
      </div>
    </div>
  );
}

/** Portrait du boss, ou icône du jeu ; décoratif, le nom est écrit à côté. Une image indisponible devient l'icône de repli. */
function SourcePicture({ source }: { source: ItemSource }) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  // Une erreur survenue avant l'hydratation n'a déclenché aucun gestionnaire : elle se lit sur l'image.
  useEffect(() => {
    const image = ref.current;
    if (image && image.complete && image.naturalWidth === 0) setFailed(true);
  }, []);
  const { props } = getImageProps({ src: failed ? itemIconUrl(null) : source.image.src, alt: "", width: 64, height: 64 });
  return (
    <span className="bis-portrait" data-crop={failed ? undefined : (source.image.crop ?? undefined)} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- getImageProps fournit déjà src et srcSet optimisés */}
      <img {...props} ref={ref} alt="" style={undefined} draggable={false} onError={failed ? undefined : () => setFailed(true)} />
    </span>
  );
}
