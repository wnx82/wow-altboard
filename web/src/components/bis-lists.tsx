"use client";

import { getImageProps } from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { enchantEffect, listLabel } from "@/lib/wow/bis/lists";
import { type ListEntry, type ListPlan, type ListRow, pickList, planList } from "@/lib/wow/bis/list-plan";
import type { CharacterBisView } from "@/lib/wow/bis/load";
import type { ItemSource } from "@/lib/wow/bis/sources";
import { ENCHANT_NAMES } from "@/lib/wow/bis/sources-data";
import { formatRelative } from "@/lib/wow/format";
import { itemIconUrl } from "@/lib/wow/icons";
import { type BisContext, StatusBadge, Worn } from "./bis-parts";
import { ItemThumb, TOOLTIP_ID } from "./item-slots";
import { ScrollRegion } from "./scroll-region";
import { StatTile } from "./ui";

const LIST_PARAM = "liste";
const percent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const pieces = (count: number) => `${count} pièce${count > 1 ? "s" : ""}`;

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

  return (
    <>
      <div className="panel flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
        <div className="segmented" role="radiogroup" aria-label="Liste">
          {lists.data.lists.map((option) => (
            <label key={option.id} className="segmented-option" title={listLabel(option.id).hint}>
              <input type="radio" className="sr-only" name="bis-list" value={option.id} checked={option.id === list.id} onChange={() => setChosen(option.id)} />
              <span>{listLabel(option.id).label}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-muted">
          Listes{" "}
          <a href={lists.url} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
            wowtbc.gg ↗
          </a>{" "}
          · lues {formatRelative(lists.fetchedAt, now)}
        </p>
        <p className="w-full text-xs text-faint">{hint}.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Pièces portées" value={`${plan.counts.equipped} / ${plan.counts.picks}`} tone={plan.counts.equipped === plan.counts.picks ? "ok" : undefined} />
        <StatTile label="Dans ses sacs ou sa banque" value={plan.counts.held} hint="à équiper" />
        <StatTile label="Chez un autre personnage" value={plan.counts.transfer} hint="à envoyer par courrier" />
        <StatTile label="À obtenir" value={plan.counts.missing} tone={plan.counts.missing > 0 ? "warn" : "ok"} />
      </div>

      <Origins plan={plan} context={context} />

      <ScrollRegion className="panel overflow-x-auto" label={`${label} par emplacement`}>
        <table className="data-table bis-table min-w-[940px]">
          <caption className="sr-only">
            {label}, {view.spec.label}
          </caption>
          <thead>
            <tr>
              <th scope="col">Emplacement</th>
              <th scope="col">{label}</th>
              <th scope="col">Où l&apos;obtenir</th>
              <th scope="col">Porté</th>
            </tr>
          </thead>
          <tbody>
            {plan.rows.map((row) => (
              <Row key={row.slot.id} row={row} plan={plan} context={context} enchants={lists.data.enchants} />
            ))}
          </tbody>
        </table>
      </ScrollRegion>

      <p className="text-xs leading-relaxed text-faint">
        Classement de wowtbc.gg pour {view.spec.label}, au niveau 60. Les pourcentages sont l&apos;écart de valeur que ce site estime entre un autre choix et le
        premier. Une couleur réunit les pièces d&apos;un même donjon ou raid. Un objet réservé à l&apos;autre faction est écarté. Les noms encore sans traduction
        officielle restent en anglais.
      </p>
    </>
  );
}

/** « D'où vient l'équipement » : une carte par donjon, raid ou zone, avec les boss ; le reste à part. */
function Origins({ plan, context }: { plan: ListPlan; context: BisContext }) {
  return (
    <section aria-label="D'où vient l'équipement" className="bis-origins">
      {plan.groups.map((group) => (
        <article key={group.place.key} className="panel bis-origin" data-group={group.tone ?? undefined}>
          <OriginHead title={group.place.label} subtitle={group.place.english === group.place.label ? null : group.place.english} entries={group.entries} />
          <OriginList entries={group.entries} context={context} />
        </article>
      ))}
      {plan.elsewhere.length > 0 && (
        <article className="panel bis-origin">
          <OriginHead title="Hors donjon et raid" subtitle="artisanat, quêtes, réputations, marchands" entries={plan.elsewhere} />
          <OriginList entries={plan.elsewhere} context={context} withDetail />
        </article>
      )}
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
        {pieces(entries.length)}
        {done > 0 && <span className="text-ok"> · {done} portée{done > 1 ? "s" : ""}</span>}
      </p>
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
            {lines.map(({ label, entry }) => (
              <p key={label} className="text-xs text-muted">
                {label} :{" "}
                <span className="quality-text" data-quality={quality(entry, context) ?? undefined}>
                  {itemLabel(entry, context)}
                </span>
                {entry.status.kind === "equipped" && <span className="text-ok"> ✓</span>}
              </p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

const itemLabel = (entry: ListEntry, context: BisContext) => context.view.items[String(entry.itemId)]?.name ?? entry.item?.name ?? `Objet n° ${entry.itemId}`;
const quality = (entry: ListEntry, context: BisContext) => context.view.items[String(entry.itemId)]?.quality ?? entry.item?.quality ?? null;

function Row({ row, plan, context, enchants }: { row: ListRow; plan: ListPlan; context: BisContext; enchants: NonNullable<CharacterBisView["lists"]>["data"]["enchants"] }) {
  const { slot, pick, owned, others } = row;
  const enchant = slot.enchant === null ? undefined : enchants[String(slot.enchant)];
  const effect = enchantEffect(enchant?.text ?? null);
  return (
    <tr data-done={pick?.status.kind === "equipped" || undefined}>
      <th scope="row" className="w-32 align-top font-semibold">
        {row.label}
      </th>
      <td className="align-top">
        <div className="space-y-2">
          {pick ? (
            <Choice entry={pick} slotId={`list:${slot.id}`} context={context} strong />
          ) : (
            <p className="text-xs text-muted">Rien : l&apos;arme conseillée se tient à deux mains.</p>
          )}
          {enchant && (
            <p className="text-xs text-muted">
              <span className="text-faint">Enchantement :</span> {ENCHANT_NAMES[String(slot.enchant)] ?? enchant.name}
              {effect && <span className="text-ok"> · {effect}</span>}
            </p>
          )}
          {owned && (
            <div className="rounded-md border border-[rgb(227_189_106/0.15)] px-2 py-1.5">
              <p className="eyebrow mb-1">En attendant, déjà possédé</p>
              <Choice entry={owned} slotId={`list:${slot.id}:owned`} context={context} />
            </div>
          )}
          {others.length > 0 && (
            <details className="gear-others">
              <summary>
                {others.length} autre{others.length > 1 ? "s" : ""} choix{pick ? "" : " avec une arme à une main"}
              </summary>
              <div className="mt-1.5 space-y-1.5">
                {others.map((entry, index) => (
                  <Choice key={`${entry.itemId}-${index}`} entry={entry} slotId={`list:${slot.id}:${index}`} context={context} tone={tone(entry, plan)} withSource />
                ))}
              </div>
            </details>
          )}
        </div>
      </td>
      <td className="align-top">{pick && <Source source={pick.source} tone={tone(pick, plan)} />}</td>
      <td className="align-top text-xs">
        <WornAt row={row} context={context} />
      </td>
    </tr>
  );
}

const tone = (entry: ListEntry, plan: ListPlan) => (entry.source.place ? plan.tones.get(entry.source.place.key) : undefined);

/** Objet porté à la même place : le premier ou le second anneau, le premier ou le second bijou. */
function WornAt({ row, context }: { row: ListRow; context: BisContext }) {
  const worn = context.view.worn[row.slot.slot] ?? [];
  const place = /[12]$/.exec(row.slot.id)?.[0];
  return <Worn items={place ? worn.slice(Number(place) - 1, Number(place)) : worn} />;
}

/** Un objet de la liste : vignette, nom (la bulle au survol), écart de valeur, où il est, et sa provenance en une ligne. */
function Choice({ entry, slotId, context, strong, withSource, tone }: { entry: ListEntry; slotId: string; context: BisContext; strong?: boolean; withSource?: boolean; tone?: number }) {
  const key = String(entry.itemId);
  const { source } = entry;
  return (
    <div className="flex items-start gap-2">
      <ItemThumb icon={context.view.items[key]?.icon ?? entry.item?.icon} quality={quality(entry, context)} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <button
            type="button"
            className={`quality-text text-left hover:underline ${strong ? "text-sm font-semibold" : "text-xs font-medium"}`}
            data-quality={quality(entry, context) ?? undefined}
            aria-describedby={context.tip?.slotId === slotId ? TOOLTIP_ID : undefined}
            {...context.events(slotId, key)}
          >
            {itemLabel(entry, context)}
          </button>
          {entry.delta !== null && (
            <span className="badge" data-tone={entry.delta > 0 ? "ok" : "muted"} title="Écart de valeur avec le premier choix, estimé par wowtbc.gg">
              {entry.delta === 0 ? "équivalent" : `${percent.format(entry.delta)} %`}
            </span>
          )}
          <StatusBadge status={entry.status} context={context} />
        </p>
        {withSource && (
          <p className="text-xs text-faint" title={source.english ?? undefined}>
            {source.title}
            {source.detail && (
              <>
                {" · "}
                <span className="bis-place-text" data-group={tone}>
                  {source.detail}
                </span>
              </>
            )}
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
